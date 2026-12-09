package com.gabriouss.grana.voicewidget

import android.content.Context
import android.widget.RemoteViews

class LivreParaGastarWidgetProvider : GranaResumoWidgetProvider() {
  override fun montar(context: Context, widgetId: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.grana_livre_widget)
    val snapshot = WidgetSnapshotStore.ler(context)
    val privado = WidgetSnapshotStore.privacidade(context, snapshot)
    /* Saldo de hoje (Gabriel, 08/12/2026): a linha do dia vem pronta do app,
       feita pelo mesmo núcleo da Início; o widget não refaz a conta. Snapshot
       de build anterior não tem `porDia` e segue com a cota "/dia". */
    val livre = snapshot?.safeToSpend
    val doDia = livre?.doDia(WidgetText.hojeISO())
    val diasRestantes = doDia?.diasRestantes ?: livre?.diasRestantes ?: 1

    if (snapshot == null || livre == null || (livre.porDia.isNotEmpty() && doDia == null)) {
      views.setTextViewText(R.id.grana_livre_valor, context.getString(R.string.grana_widget_sem_dados))
      views.setTextViewText(R.id.grana_livre_apoio, context.getString(R.string.grana_widget_abrir_atualizar))
      views.setTextViewText(R.id.grana_livre_atualizado, snapshot?.let { WidgetText.atualizado(it.updatedAt) } ?: "")
    } else if (livre.semSaldo && (doDia?.saldoHoje ?: 0.0) >= 0.0) {
      views.setTextViewText(R.id.grana_livre_valor, context.getString(R.string.grana_livre_sem_saldo))
      views.setTextViewText(R.id.grana_livre_apoio, WidgetText.diasRestantes(diasRestantes))
      views.setTextViewText(R.id.grana_livre_atualizado, WidgetText.atualizado(snapshot.updatedAt))
    } else {
      views.setTextViewText(
        R.id.grana_livre_valor,
        doDia?.let { WidgetText.saldoDoDia(it.saldoHoje, privado) }
          ?: "${WidgetText.valor(livre.livrePorDia, privado)}/dia",
      )
      views.setTextViewText(
        R.id.grana_livre_apoio,
        "${WidgetText.valor(livre.livreTotal, privado)} no total · ${WidgetText.dias(diasRestantes)}",
      )
      views.setTextViewText(R.id.grana_livre_atualizado, WidgetText.atualizado(snapshot.updatedAt))
    }

    views.setOnClickPendingIntent(
      R.id.grana_livre_raiz,
      WidgetRegistry.pendingDeepLink(context, widgetId, 200_000, "com.gabriouss.grana://safe-to-spend"),
    )
    return views
  }
}
