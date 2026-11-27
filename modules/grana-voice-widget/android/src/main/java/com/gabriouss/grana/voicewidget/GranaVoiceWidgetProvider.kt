package com.gabriouss.grana.voicewidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.RemoteViews
import android.widget.Toast
import java.util.UUID

/**
 * O widget 1x1 em si. Um toque alterna entre começar e encerrar a gravação.
 *
 * Nada aqui grava nem envia nada: o provider só desenha e repassa o toque pro
 * `GranaVoiceCaptureService`. É um BroadcastReceiver — tem alguns segundos de
 * vida por evento e é morto logo depois, então qualquer trabalho de verdade
 * feito aqui dentro seria interrompido no meio.
 */
class GranaVoiceWidgetProvider : AppWidgetProvider() {

  companion object {
    const val ACAO_TOQUE = "com.gabriouss.grana.voicewidget.TOQUE"
    private const val ACAO_CONFERIR = "com.gabriouss.grana.voicewidget.CONFERIR"

    fun desenhar(context: Context, manager: AppWidgetManager, ids: IntArray) {
      val (estado, abreApp) = EstadoWidget.estadoParaToque(context)
      for (id in ids) {
        val views = RemoteViews(context.packageName, R.layout.grana_voice_widget)

        when (estado) {
          EstadoWidget.OUVINDO -> {
            // Inverte o repouso de propósito: ocioso é círculo claro com
            // ícone escuro, ativo vira círculo escuro com ícone menta —
            // mesmo padrão que "Lançando…" (processando) já usava, então os
            // dois estados "o sistema está fazendo algo" ficam consistentes
            // entre si. Nunca usa a cor de atenção/coral aqui: essa é a
            // exceção reservada só pra "não dá pra gravar".
            views.setInt(R.id.grana_voice_circulo, "setBackgroundResource", R.drawable.grana_voice_fundo)
            views.setImageViewResource(R.id.grana_voice_circulo, R.drawable.ic_grana_voice_mic_menta)
            views.setTextViewText(R.id.grana_voice_rotulo, context.getString(R.string.grana_voice_ouvindo))
            views.setContentDescription(R.id.grana_voice_circulo, context.getString(R.string.grana_voice_ouvindo))
          }
          EstadoWidget.PREPARANDO, EstadoWidget.PENDENTE, EstadoWidget.PROCESSANDO -> {
            views.setInt(R.id.grana_voice_circulo, "setBackgroundResource", R.drawable.grana_voice_fundo)
            views.setImageViewResource(R.id.grana_voice_circulo, R.drawable.ic_grana_voice_processando)
            val rotulo = when (estado) {
              EstadoWidget.PREPARANDO -> R.string.grana_voice_preparando
              EstadoWidget.PENDENTE -> R.string.grana_voice_pendente
              else -> R.string.grana_voice_processando
            }
            views.setTextViewText(R.id.grana_voice_rotulo, context.getString(rotulo))
            views.setContentDescription(R.id.grana_voice_circulo, context.getString(rotulo))
          }
          EstadoWidget.REPETIR -> {
            views.setInt(R.id.grana_voice_circulo, "setBackgroundResource", R.drawable.grana_voice_fundo_gradiente)
            views.setImageViewResource(R.id.grana_voice_circulo, R.drawable.ic_grana_voice_mic)
            views.setTextViewText(R.id.grana_voice_rotulo, context.getString(R.string.grana_voice_repetir))
            views.setContentDescription(R.id.grana_voice_circulo, context.getString(R.string.grana_voice_repetir))
          }
          EstadoWidget.ATENCAO -> {
            views.setInt(R.id.grana_voice_circulo, "setBackgroundResource", R.drawable.grana_voice_fundo)
            views.setImageViewResource(R.id.grana_voice_circulo, R.drawable.ic_grana_voice_atencao)
            views.setTextViewText(R.id.grana_voice_rotulo, context.getString(R.string.grana_voice_atencao))
            views.setContentDescription(R.id.grana_voice_circulo, context.getString(R.string.grana_voice_atencao_desc))
          }
          else -> {
            views.setInt(R.id.grana_voice_circulo, "setBackgroundResource", R.drawable.grana_voice_fundo_gradiente)
            views.setImageViewResource(R.id.grana_voice_circulo, R.drawable.ic_grana_voice_mic)
            views.setTextViewText(R.id.grana_voice_rotulo, context.getString(R.string.grana_voice_ocioso))
            views.setContentDescription(R.id.grana_voice_circulo, context.getString(R.string.grana_voice_ocioso))
          }
        }

        // O toque emitido enquanto processa só pode conferir, mesmo que chegue depois do ACK.
        val abrir = if (abreApp) pendingDeAbrirApp(context, id) else null
        val toque = abrir ?: pendingDeToque(context, id, abreApp || estado == EstadoWidget.PROCESSANDO)
        views.setOnClickPendingIntent(R.id.grana_voice_raiz, toque)

        manager.updateAppWidget(id, views)
      }
    }

    private fun intentDeAbrirApp(context: Context): Intent? =
      context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

    private fun pendingDeAbrirApp(context: Context, widgetId: Int): PendingIntent? {
      val intent = intentDeAbrirApp(context) ?: return null
      var flags = PendingIntent.FLAG_UPDATE_CURRENT
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
      /* requestCode deslocado pra não colidir com o PendingIntent de toque
         deste mesmo widget, que usa o próprio id. */
      return PendingIntent.getActivity(context, 100_000 + widgetId, intent, flags)
    }

    private fun pendingDeToque(context: Context, widgetId: Int, conferir: Boolean): PendingIntent {
      val intent = Intent(context, GranaVoiceWidgetProvider::class.java).apply {
        action = if (conferir) ACAO_CONFERIR else ACAO_TOQUE
        /* Um requestCode por widget: sem isto, duas instâncias do widget na
           tela compartilhariam o mesmo PendingIntent e a segunda sobrescreveria
           os extras da primeira. */
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      }
      var flags = PendingIntent.FLAG_UPDATE_CURRENT
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
      return PendingIntent.getBroadcast(context, widgetId, intent, flags)
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    desenhar(context, manager, ids)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    val acao = intent.action
    if (acao != ACAO_TOQUE && acao != ACAO_CONFERIR) return

    try {
      if (acao == ACAO_TOQUE) EstadoWidget.recuperarCapturaInterrompida(context)
      val (estado, abreApp) = EstadoWidget.estadoParaToque(context)
      if (abreApp || (acao == ACAO_CONFERIR && estado != EstadoWidget.PROCESSANDO)) {
        abrirAppPeloToque(context)
        return
      }
      if (estado == EstadoWidget.PREPARANDO || estado == EstadoWidget.PROCESSANDO) return

      val servico = Intent(context, GranaVoiceCaptureService::class.java)
      if (estado == EstadoWidget.OUVINDO) {
        servico.action = GranaVoiceCaptureService.ACAO_ENCERRAR
      } else {
        servico.action = GranaVoiceCaptureService.ACAO_INICIAR
        // Só o serviço, depois de MediaRecorder.start(), pode dizer "Ouvindo".
        val requestId = UUID.randomUUID().toString()
        EstadoWidget.preparar(context, requestId)
        servico.putExtra("requestId", requestId)
      }

      /* Iniciar serviço em primeiro plano a partir de um toque em widget é
         permitido pelo Android mesmo com o app fechado — interação do usuário
         com um widget está na lista de exceções à restrição de FGS em segundo
         plano. */
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(servico)
      else context.startService(servico)
    } catch (erro: Exception) {
      if (acao == ACAO_CONFERIR) {
        android.util.Log.e("GranaVoz", "não consegui ler o estado da fala no widget", erro)
        abrirAppPeloToque(context)
        return
      }
      android.util.Log.e("GranaVoz", "não consegui iniciar a captura do widget", erro)
      // O recibo não pode depender do mesmo storage/desenho que acabou de falhar.
      try {
        EstadoWidget.definir(context, EstadoWidget.REPETIR)
      } catch (falhaDeEstado: Exception) {
        android.util.Log.e("GranaVoz", "não consegui mostrar a falha no widget", falhaDeEstado)
      }
      VoiceCaptureReceipt.publicar(context, R.string.grana_voice_interrompida_titulo, R.string.grana_voice_interrompida_texto)
    }
  }

  private fun abrirAppPeloToque(context: Context) {
    try {
      context.startActivity(checkNotNull(intentDeAbrirApp(context)))
    } catch (erro: Exception) {
      android.util.Log.e("GranaVoz", "não consegui abrir o app pelo widget de voz", erro)
      runCatching {
        Toast.makeText(context, R.string.grana_voice_abrir_app_falha, Toast.LENGTH_SHORT).show()
      }.onFailure { android.util.Log.e("GranaVoz", "não consegui mostrar o aviso de abertura", it) }
    }
  }

  override fun onEnabled(context: Context) {
    /* Widget recém-adicionado (ou app atualizado/aparelho reiniciado) nunca
       começa "ouvindo": um estado de gravação salvo em disco pode ter
       sobrevivido a um processo morto no meio. */
    EstadoWidget.definir(context, EstadoWidget.OCIOSO)
  }
}
