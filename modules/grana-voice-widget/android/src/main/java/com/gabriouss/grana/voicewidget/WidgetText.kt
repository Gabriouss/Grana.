package com.gabriouss.grana.voicewidget

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToLong

object WidgetText {
  private val localeBrasil = Locale("pt", "BR")

  fun dinheiro(valor: Double): String = NumberFormat.getCurrencyInstance(localeBrasil).format(valor)

  fun valor(valor: Double, privado: Boolean): String = if (privado) "••••" else dinheiro(valor)

  /** Saldo que pode ser negativo, como `formatBRLSaldo` (lib/format.ts): sinal
      de menos tipográfico antes do "R$" ("− R$ 28,25"), nunca "-R$". */
  fun saldo(valor: Double, privado: Boolean): String = when {
    privado -> "••••"
    valor < -0.004 -> "− ${dinheiro(-valor)}"
    else -> dinheiro(maxOf(0.0, valor))
  }

  /** Linha principal do Livre: mesmo texto do card da Início
      (components/SafeToSpendCard.tsx), "livre hoje" ou "acima da cota de hoje". */
  fun saldoDoDia(valor: Double, privado: Boolean): String =
    if (valor < -0.004) "${saldo(valor, privado)} acima da cota de hoje" else "${saldo(valor, privado)} livre hoje"

  /** "AAAA-MM-DD" do dia local do aparelho, a mesma chave de `porDia`. */
  fun hojeISO(agora: Calendar = Calendar.getInstance()): String = String.format(
    Locale.US, "%04d-%02d-%02d",
    agora.get(Calendar.YEAR), agora.get(Calendar.MONTH) + 1, agora.get(Calendar.DAY_OF_MONTH),
  )

  /** Mesmo texto de `rotuloDiasRestantes` (lib/safe-to-spend.ts), que a Início
      e o Granabô usam: "1 dia restante" no último dia do mês. */
  fun diasRestantes(dias: Int): String = if (dias == 1) "1 dia restante" else "$dias dias restantes"

  /** Versão curta, na linha do total: "1 dia" / "N dias". */
  fun dias(dias: Int): String = if (dias == 1) "1 dia" else "$dias dias"

  fun atualizado(iso: String): String {
    val data = parseInstant(iso) ?: return "Última atualização"
    val hoje = Calendar.getInstance()
    val outra = Calendar.getInstance().apply { time = data }
    return if (
      hoje.get(Calendar.YEAR) == outra.get(Calendar.YEAR) &&
      hoje.get(Calendar.DAY_OF_YEAR) == outra.get(Calendar.DAY_OF_YEAR)
    ) {
      "Atualizado ${SimpleDateFormat("HH:mm", localeBrasil).format(data)}"
    } else {
      "Atualizado ${SimpleDateFormat("dd/MM", localeBrasil).format(data)}"
    }
  }

  fun vencimento(iso: String): String {
    val data = try {
      SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }.parse(iso)
    } catch (_: Exception) {
      null
    } ?: return "Ver vencimento"

    val hoje = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val alvo = Calendar.getInstance().apply {
      time = data
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val dias = ((alvo.timeInMillis - hoje.timeInMillis) / 86_400_000.0).roundToLong().toInt()
    return when (dias) {
      0 -> "vence hoje"
      1 -> "vence amanhã"
      else -> if (dias < 0) {
        "venceu ${SimpleDateFormat("dd/MM", localeBrasil).format(data)}"
      } else {
        "vence ${SimpleDateFormat("dd/MM", localeBrasil).format(data)}"
      }
    }
  }

  private fun parseInstant(iso: String): Date? {
    val formatos = listOf(
      "yyyy-MM-dd'T'HH:mm:ss.SSSX",
      "yyyy-MM-dd'T'HH:mm:ssX",
    )
    for (formato in formatos) {
      try {
        return SimpleDateFormat(formato, Locale.US).apply {
          isLenient = false
          timeZone = TimeZone.getTimeZone("UTC")
        }.parse(iso)
      } catch (_: Exception) {}
    }
    return null
  }
}
