package android.widget
import android.app.PendingIntent
import android.content.Context
class RemoteViews(name:String,layout:Int) {
  val texts=mutableMapOf<Int,String>()
  fun setInt(id:Int,method:String,value:Int) {}
  fun setImageViewResource(id:Int,value:Int) {}
  fun setTextViewText(id:Int,value:String) { texts[id]=value }
  fun setContentDescription(id:Int,value:String) {}
  var click:PendingIntent?=null
  fun setOnClickPendingIntent(id:Int,pending:PendingIntent) { click=pending }
}

class Toast(private val context:Context,private val text:Int) {
  fun show() { context.toasts.add(text) }
  companion object {
    const val LENGTH_SHORT=0
    fun makeText(context:Context,text:Int,duration:Int)=Toast(context,text)
  }
}
