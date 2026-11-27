package com.gabriouss.grana.voicewidget
import android.content.*
import android.appwidget.AppWidgetManager
import android.os.Build
import android.util.Log

fun main() {
  var checks=0
  val failures=mutableListOf<String>()
  fun expect(label:String,value:Boolean) { checks++; if(!value) failures.add(label) }
  fun fresh():Context { AppWidgetManager.current=AppWidgetManager(); Log.errors.clear(); return Context() }
  fun touch(c:Context,intent:Intent=Intent().setAction(GranaVoiceWidgetProvider.ACAO_TOQUE)):Throwable?=try {
    GranaVoiceWidgetProvider().onReceive(c,intent); null
  } catch(e:Throwable) { e }
  fun click()=AppWidgetManager.current.updates.last().click
  fun stamp(c:Context,desde:Long) { c.prefs.edit().putLong("estadoDesde",desde).apply() }
  for(sdk in listOf(25,33)) {
    Build.VERSION.SDK_INT=sdk
    val c=fresh()
    expect("normal $sdk nao escapa",touch(c)==null)
    expect("normal $sdk inicia uma vez",c.starts.size==1)
    expect("normal $sdk acao iniciar",c.starts.singleOrNull()?.action==GranaVoiceCaptureService.ACAO_INICIAR)
    val request=c.starts.singleOrNull()?.extras?.get("requestId") as? String
    expect("normal $sdk request vinculado",request!=null && EstadoWidget.pertenceACaptura(c,request))
    expect("normal $sdk commit antes do servico",c.commits==1 && EstadoWidget.atual(c)==EstadoWidget.PREPARANDO)
    expect("normal $sdk sem recibo de erro",c.notifications.attempts==0)
  }
  Build.VERSION.SDK_INT=33
  for(failure in listOf("commit-false","commit-false-apply-throws","commit-false-notify-throws","prefs-throws","redraw-throws","start-throws")) {
    val c=fresh()
    c.failCommit=failure.startsWith("commit-false")
    c.failApply=failure=="commit-false-apply-throws"
    c.failPrefs=failure=="prefs-throws"
    c.notifications.fail=failure=="commit-false-notify-throws"
    AppWidgetManager.current.failUpdate=failure=="redraw-throws"
    c.failStart=failure=="start-throws"
    expect("$failure zero escape",touch(c)==null)
    expect("$failure zero captura iniciada",c.starts.isEmpty())
    expect("$failure chamadas de start",c.startAttempts==if(failure=="start-throws") 1 else 0)
    expect("$failure recibo independente tentado",c.notifications.attempts==1)
    if(!c.notifications.fail) expect("$failure recibo entregue com canal inicialmente ausente",c.notifications.delivered==listOf(4712))
    else expect("$failure notificacao falha deixa log",Log.errors.any { it.contains("recibo da captura") })
    if(failure=="commit-false") {
      expect("commit false real exercitado",c.commits==1)
      expect("estado repetir",EstadoWidget.atual(c)==EstadoWidget.REPETIR)
    }
    if(failure=="commit-false-apply-throws") expect("falha secundaria registrada",Log.errors.any { it.contains("mostrar a falha") })
  }
  run {
    val c=fresh(); EstadoWidget.preparar(c,"capture-live"); EstadoWidget.definir(c,EstadoWidget.OUVINDO)
    c.starts.clear(); c.commits=0
    expect("ouvindo encerra sem escape",touch(c)==null)
    expect("ouvindo nao prepara de novo",c.commits==0)
    expect("ouvindo envia encerrar",c.starts.singleOrNull()?.action==GranaVoiceCaptureService.ACAO_ENCERRAR)
    expect("ouvindo sem recibo erro",c.notifications.attempts==0)
  }
  for(state in listOf(EstadoWidget.PREPARANDO,EstadoWidget.PROCESSANDO)) {
    val c=fresh(); EstadoWidget.preparar(c,"busy"); EstadoWidget.definir(c,state); c.commits=0
    expect("$state atual fica ocupado",touch(c)==null && c.starts.isEmpty() && c.launches.isEmpty() && c.commits==0)
  }
  for(state in listOf(EstadoWidget.PENDENTE,EstadoWidget.ATENCAO)) {
    val c=fresh(); EstadoWidget.preparar(c,"guardada"); EstadoWidget.definir(c,state); c.commits=0
    val pending=click()
    expect("$state vincula Activity do app",pending?.kind=="activity" && pending.intent.action=="launch-app")
    expect("$state toque de desenho antigo abre app",touch(c)==null && c.launches.singleOrNull()?.action=="launch-app")
    expect("$state preserva request e estado",c.starts.isEmpty() && c.commits==0 &&
      EstadoWidget.atual(c)==state && EstadoWidget.pertenceACaptura(c,"guardada"))
  }
  run {
    val c=fresh(); EstadoWidget.preparar(c,"guardada"); EstadoWidget.definir(c,EstadoWidget.PROCESSANDO); c.commits=0
    val antigo=click()!!.intent
    stamp(c,System.currentTimeMillis()-119_000L)
    expect("processando antes do limite espera",touch(c,antigo)==null && c.launches.isEmpty())
    stamp(c,System.currentTimeMillis()-120_000L)
    expect("processando no limite abre no primeiro toque sem redesenho",touch(c,antigo)==null &&
      c.launches.singleOrNull()?.action=="launch-app")
    EstadoWidget.redesenhar(c)
    expect("processando vencido vincula Activity em novo desenho",click()?.kind=="activity")
    expect("processando vencido preserva estado, pedido e captura",c.starts.isEmpty() && c.commits==0 &&
      EstadoWidget.atual(c)==EstadoWidget.PROCESSANDO && EstadoWidget.pertenceACaptura(c,"guardada"))
    EstadoWidget.definir(c,EstadoWidget.OCIOSO)
    expect("toque de processamento antigo apos conclusao so abre",touch(c,antigo)==null &&
      c.launches.size==2 && c.starts.isEmpty() && c.commits==0)
    EstadoWidget.preparar(c,"nova-fala"); EstadoWidget.definir(c,EstadoWidget.OUVINDO)
    expect("toque de processamento antigo nao encerra captura nova",touch(c,antigo)==null &&
      c.starts.isEmpty() && EstadoWidget.pertenceACaptura(c,"nova-fala"))
  }
  run {
    val c=fresh(); EstadoWidget.preparar(c,"guardada"); EstadoWidget.definir(c,EstadoWidget.PROCESSANDO); c.commits=0
    val pendente=click()!!.intent
    c.failPrefs=true
    expect("toque de conferencia ainda abre com falha na leitura",touch(c,pendente)==null &&
      c.launches.singleOrNull()?.action=="launch-app")
    c.failPrefs=false
    expect("falha na leitura preserva processamento e pedido",c.starts.isEmpty() && c.commits==0 &&
      c.notifications.attempts==0 && EstadoWidget.atual(c)==EstadoWidget.PROCESSANDO &&
      EstadoWidget.pertenceACaptura(c,"guardada"))
  }
  for (caso in listOf("sem-carimbo","relogio-recuou")) {
    val c=fresh(); EstadoWidget.preparar(c,"guardada"); EstadoWidget.definir(c,EstadoWidget.PROCESSANDO); c.commits=0
    stamp(c,if(caso=="sem-carimbo") 0L else System.currentTimeMillis()+60_000L)
    expect("$caso nunca vira espera indefinida",touch(c)==null && c.launches.size==1 && c.starts.isEmpty() && c.commits==0)
  }
  for (semLauncher in listOf(true,false)) {
    val c=fresh(); EstadoWidget.preparar(c,"guardada"); EstadoWidget.definir(c,EstadoWidget.PENDENTE); c.commits=0
    c.packageManager.hasLauncher=!semLauncher
    c.failLaunch=!semLauncher
    expect("falha de abertura tem aviso visivel $semLauncher",touch(c)==null &&
      c.toasts==listOf(R.string.grana_voice_abrir_app_falha))
    expect("falha de abertura preserva fala $semLauncher",c.starts.isEmpty() && c.commits==0 &&
      c.notifications.attempts==0 && EstadoWidget.atual(c)==EstadoWidget.PENDENTE &&
      EstadoWidget.pertenceACaptura(c,"guardada"))
  }
  run {
    val c=fresh(); c.failPrefs=true
    val escaped=try { GranaVoiceWidgetProvider().onReceive(c,Intent().setAction("unrelated")); false } catch(e:Throwable) { true }
    expect("acao alheia nao acessa prefs",!escaped && c.starts.isEmpty() && c.notifications.attempts==0)
  }
  println("item24: $checks assercoes; ${failures.size} falhas")
  failures.forEach { println("FAIL: $it") }
  check(failures.isEmpty()) { "item24 nao aprovado" }
}
