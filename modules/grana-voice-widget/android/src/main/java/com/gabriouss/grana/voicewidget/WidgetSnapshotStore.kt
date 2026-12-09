package com.gabriouss.grana.voicewidget

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Cota e saldo de um dia, calculados pelo app com o núcleo da regra 20
    (`porDia` em lib/widgets-home-snapshot.ts). O widget só lê a linha do dia. */
data class LivreDoDia(
  val dia: String,
  val livrePorDia: Double,
  val saldoHoje: Double,
  val diasRestantes: Int,
)

data class LivreWidget(
  /** Cota do dia em que o app fez a conta. */
  val livrePorDia: Double,
  val livreTotal: Double,
  val diasRestantes: Int,
  val semSaldo: Boolean,
  /** De hoje até o fim do mês. Vazia em snapshot gravado por build anterior. */
  val porDia: List<LivreDoDia> = emptyList(),
) {
  /** Linha de `hojeISO`. null com `porDia` cheia: dia fora da conta (mês novo),
      só o app sabe o número. */
  fun doDia(hojeISO: String): LivreDoDia? = porDia.firstOrNull { it.dia == hojeISO }
}

data class CompromissoWidget(
  val id: String,
  val description: String,
  val amount: Double,
  val dueDate: String,
  val overdue: Boolean,
  val recurring: Boolean,
  /** Já paga; o app só manda paga que vence no mês atual. */
  val paid: Boolean,
)

data class CofrinhoWidget(
  val id: String,
  val title: String,
  val currentAmount: Double,
  val targetAmount: Double,
  val progress: Int,
  val completed: Boolean,
)

data class SnapshotWidgets(
  val userId: String,
  val updatedAt: String,
  val privacyHidden: Boolean,
  val safeToSpend: LivreWidget,
  val nextCommitment: CompromissoWidget?,
  /** Atrasadas de qualquer mês e todas as do mês atual, pagas no fim. */
  val commitments: List<CompromissoWidget>,
  /** Quantas são ao todo; a lista vem limitada pelo app. */
  val commitmentsCount: Int,
  val goal: CofrinhoWidget?,
)

/** Snapshot mínimo cifrado em AES/GCM com chave não exportável do Keystore. */
object WidgetSnapshotStore {
  private const val PREFS = "grana_home_widgets"
  private const val CHAVE_PAYLOAD = "snapshot_payload"
  private const val CHAVE_IV = "snapshot_iv"
  private const val CHAVE_PRIVACIDADE = "privacy_hidden"
  private const val ALIAS = "grana_home_widgets_v1"
  private const val TRANSFORMACAO = "AES/GCM/NoPadding"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun chave(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }

    val gerador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    gerador.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setRandomizedEncryptionRequired(true)
        .build()
    )
    return gerador.generateKey()
  }

  private var versao = 0L
  private var sessao = 0L
  private var donoDefinido = false
  private var usuarioEsperado: String? = null
  private val snapshotDoLote = ThreadLocal<Lote>()
  internal data class Lote(val versao: Long, val snapshot: SnapshotWidgets?)
  private data class Leitura(val versao: Long, val iv: String?, val payload: String?, val usuario: String?)

  fun salvar(context: Context, json: String) {
    val snapshot = interpretar(json) ?: throw IllegalArgumentException("Snapshot de widgets inválido")
    val origem = synchronized(this) {
      if (donoDefinido && usuarioEsperado != snapshot.userId) return
      sessao
    }
    val cipher = Cipher.getInstance(TRANSFORMACAO).apply { init(Cipher.ENCRYPT_MODE, chave()) }
    val cifrado = cipher.doFinal(json.toByteArray(Charsets.UTF_8))
    synchronized(this) {
      if (origem != sessao) return
      prefs(context).edit()
        .putString(CHAVE_IV, Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
        .putString(CHAVE_PAYLOAD, Base64.encodeToString(cifrado, Base64.NO_WRAP))
        .apply()
      versao++
    }
  }

  internal fun lerLote(context: Context): Lote {
    val leitura = synchronized(this) {
      val preferencias = prefs(context)
      Leitura(versao, preferencias.getString(CHAVE_IV, null), preferencias.getString(CHAVE_PAYLOAD, null), usuarioEsperado)
    }
    val iv = leitura.iv ?: return Lote(leitura.versao, null)
    val payload = leitura.payload ?: return Lote(leitura.versao, null)
    val chaveDeLeitura = try { chave() } catch (erro: Exception) {
      android.util.Log.w("GranaWidget", "chave temporariamente indispon?vel", erro)
      return Lote(leitura.versao, null)
    }
    val snapshot = try {
      val cipher = Cipher.getInstance(TRANSFORMACAO).apply {
        init(Cipher.DECRYPT_MODE, chaveDeLeitura, GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
      }
      interpretar(String(cipher.doFinal(Base64.decode(payload, Base64.NO_WRAP)), Charsets.UTF_8))
    } catch (erro: Exception) {
      // Keystore temporariamente indisponível: preserve a cópia cifrada.
      android.util.Log.w("GranaWidget", "não consegui decifrar o snapshot", erro)
      return Lote(leitura.versao, null)
    }
    if (snapshot == null || (leitura.usuario != null && snapshot.userId != leitura.usuario)) {
      synchronized(this) {
        if (leitura.versao != versao) return Lote(leitura.versao, null)
        removerSnapshot(context)
        return Lote(versao, null)
      }
    }
    return Lote(leitura.versao, snapshot)
  }

  internal fun <T> comLote(lote: Lote, bloco: () -> T): T {
    snapshotDoLote.set(lote)
    try { return bloco() } finally { snapshotDoLote.remove() }
  }

  fun ler(context: Context): SnapshotWidgets? {
    val lote = snapshotDoLote.get()
    return if (lote == null) lerLote(context).snapshot else lote.snapshot
  }

  @Synchronized
  internal fun loteAtual(lote: Lote): Boolean = lote.versao == versao

  @Synchronized
  internal fun publicarSeAtual(lote: Lote, publicar: () -> Unit) {
    if (lote.versao == versao) publicar()
  }

  @Synchronized
  fun garantirUsuario(context: Context, userId: String) {
    if (donoDefinido && usuarioEsperado == userId) return
    val trocaConfirmada = donoDefinido && usuarioEsperado != null
    donoDefinido = true
    usuarioEsperado = userId
    sessao++
    if (trocaConfirmada) removerSnapshot(context) else versao++
    GranaResumoWidgetProvider.neutralizar(context, Lote(versao, null))
  }

  @Synchronized
  fun definirPrivacidade(context: Context, hidden: Boolean) {
    val preferencias = prefs(context)
    if (preferencias.contains(CHAVE_PRIVACIDADE) && preferencias.getBoolean(CHAVE_PRIVACIDADE, false) == hidden) return
    preferencias.edit().putBoolean(CHAVE_PRIVACIDADE, hidden).apply()
    if (hidden) GranaResumoWidgetProvider.neutralizar(context, Lote(versao, null))
  }

  fun privacidade(context: Context, snapshot: SnapshotWidgets?): Boolean {
    val preferencias = prefs(context)
    return if (preferencias.contains(CHAVE_PRIVACIDADE)) {
      preferencias.getBoolean(CHAVE_PRIVACIDADE, false)
    } else {
      snapshot?.privacyHidden ?: false
    }
  }

  @Synchronized
  fun limpar(context: Context) {
    donoDefinido = true
    usuarioEsperado = null
    sessao++
    removerSnapshot(context)
    GranaResumoWidgetProvider.neutralizar(context, Lote(versao, null))
  }

  private fun removerSnapshot(context: Context) {
    prefs(context).edit().remove(CHAVE_IV).remove(CHAVE_PAYLOAD).apply()
    versao++
  }

  private fun numero(objeto: JSONObject, nome: String): Double {
    val valor = objeto.optDouble(nome, Double.NaN)
    if (!valor.isFinite()) throw IllegalArgumentException(nome)
    return valor
  }

  private fun compromissoDe(objeto: JSONObject) = CompromissoWidget(
    id = objeto.getString("id"),
    description = objeto.optString("description", "Conta"),
    amount = numero(objeto, "amount"),
    dueDate = objeto.getString("dueDate"),
    overdue = objeto.optBoolean("overdue"),
    recurring = objeto.optBoolean("recurring"),
    paid = objeto.optBoolean("paid"),
  )

  private fun interpretar(json: String): SnapshotWidgets? {
    return try {
      val raiz = JSONObject(json)
      if (raiz.optInt("version") != 1) throw IllegalArgumentException("version")
      val userId = raiz.optString("userId")
      val updatedAt = raiz.optString("updatedAt")
      if (userId.isBlank() || updatedAt.isBlank()) throw IllegalArgumentException("identity")

      val livre = raiz.getJSONObject("safeToSpend")
      val compromisso = raiz.optJSONObject("nextCommitment")?.let { compromissoDe(it) }
      /* Snapshot gravado por uma versão do app anterior à lista só tem
         `nextCommitment`: vira uma lista de um item, em vez de widget vazio. */
      val lista = raiz.optJSONArray("commitments")?.let { arr ->
        (0 until arr.length()).map { compromissoDe(arr.getJSONObject(it)) }
      } ?: listOfNotNull(compromisso)
      val totalDaLista = raiz.optInt("commitmentsCount", lista.size).coerceAtLeast(lista.size)
      val cofrinho = raiz.optJSONObject("goal")?.let {
        CofrinhoWidget(
          id = it.getString("id"),
          title = it.optString("title", "Cofrinho"),
          currentAmount = numero(it, "currentAmount"),
          targetAmount = numero(it, "targetAmount"),
          progress = it.optInt("progress").coerceIn(0, 100),
          completed = it.optBoolean("completed"),
        )
      }

      SnapshotWidgets(
        userId = userId,
        updatedAt = updatedAt,
        privacyHidden = raiz.optBoolean("privacyHidden"),
        safeToSpend = LivreWidget(
          livrePorDia = numero(livre, "livrePorDia"),
          livreTotal = numero(livre, "livreTotal"),
          diasRestantes = livre.optInt("diasRestantes", 1).coerceAtLeast(1),
          semSaldo = livre.optBoolean("semSaldo"),
          porDia = livre.optJSONArray("porDia")?.let { arr ->
            (0 until arr.length()).map { i ->
              val d = arr.getJSONObject(i)
              LivreDoDia(
                dia = d.getString("dia"),
                livrePorDia = numero(d, "livrePorDia"),
                saldoHoje = numero(d, "saldoHoje"),
                diasRestantes = d.optInt("diasRestantes", 1).coerceAtLeast(1),
              )
            }
          } ?: emptyList(),
        ),
        nextCommitment = compromisso,
        commitments = lista,
        commitmentsCount = totalDaLista,
        goal = cofrinho,
      )
    } catch (_: Exception) {
      null
    }
  }
}
