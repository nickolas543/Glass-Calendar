package pe.nickolas.glasscalendar

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Avisa aunque la app esté cerrada. La pantalla (src/notify.ts) entrega la lista ya calculada y aquí se guarda;
 * solo se programa la alarma más próxima, y al sonar se programa la siguiente.
 * Las horas son de reloj ("2026-12-24T09:00"): escritas así, compararlas como texto es compararlas en el tiempo.
 */
object Reminders {
  private const val CHANNEL = "recordatorios"
  private fun box(c: Context) = c.getSharedPreferences("avisos", Context.MODE_PRIVATE)
  private fun clock() = SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US)
  private fun items(plan: String?) = JSONArray(plan ?: "[]").let { all -> List(all.length()) { all.getJSONObject(it) } }

  @Synchronized fun set(c: Context, plan: String) {
    // Lo que tocaba en este mismo minuto sale antes de cambiar la lista.
    ring(c)
    box(c).edit().putString("plan", plan).commit()
    arm(c)
  }

  /** Muestra lo que toca y no se había mostrado. Lo atrasado sale solo si todavía sirve (`until`). */
  @Synchronized fun ring(c: Context) {
    val now = clock().format(Date())
    val last = box(c).getString("last", null) ?: now
    for (a in items(box(c).getString("plan", null))) {
      val at = a.getString("at")
      if (at > last && at <= now && now <= a.getString("until")) show(c, (at + a.getString("title")).hashCode(), a.getString("title"), a.getString("body"))
    }
    box(c).edit().putString("last", now).commit()
    arm(c)
  }

  private fun arm(c: Context) {
    val last = box(c).getString("last", null) ?: ""
    val alarms = c.getSystemService(AlarmManager::class.java)
    val ring = PendingIntent.getBroadcast(c, 0, Intent(c, RemindReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val next: JSONObject = items(box(c).getString("plan", null)).filter { it.getString("at") > last }.minByOrNull { it.getString("at") } ?: return alarms.cancel(ring)
    val at = clock().parse(next.getString("at"))!!.time
    if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
  }

  fun show(c: Context, id: Int, title: String, body: String) {
    val manager = NotificationManagerCompat.from(c)
    if (!manager.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= 26) c.getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(CHANNEL, "Recordatorios", NotificationManager.IMPORTANCE_HIGH))
    val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
    val note = NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_aviso).setColor(0xFF5AA9E6.toInt())
      .setContentTitle(title).setContentText(body).setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setContentIntent(open).setAutoCancel(true).build()
    try { manager.notify(id, note) } catch (_: SecurityException) {}
  }
}

/** Suena la alarma, se reinició el teléfono, se actualizó la app o cambió la hora. */
class RemindReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, i: Intent) = Reminders.ring(c)
}
