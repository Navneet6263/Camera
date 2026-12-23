package com.shootonce.videoengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Keeps the app process alive while the export queue runs in the background.
 * It does no work itself; the queue (driven from JS) starts it before the first
 * job and stops it after the last. Texts arrive translated from JS.
 */
class ExportService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    isRunning = true
  }

  override fun onDestroy() {
    isRunning = false
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = buildNotification(
      this,
      intent?.getStringExtra(EXTRA_TITLE).orEmpty(),
      intent?.getStringExtra(EXTRA_TEXT).orEmpty(),
    )
    when {
      Build.VERSION.SDK_INT >= 35 ->
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING)
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ->
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
      else -> startForeground(NOTIFICATION_ID, notification)
    }
    return START_NOT_STICKY
  }

  // Android 15+ limits mediaProcessing services to 6 hours; stop cleanly if reached.
  override fun onTimeout(startId: Int, fgsType: Int) {
    stopSelf()
  }

  companion object {
    private const val CHANNEL_ID = "exports"
    private const val NOTIFICATION_ID = 4107
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_TEXT = "text"

    @Volatile
    var isRunning = false
      private set

    /** Starts the service, or only updates its notification when it already runs. */
    fun startOrUpdate(context: Context, title: String, text: String) {
      if (isRunning) {
        manager(context).notify(NOTIFICATION_ID, buildNotification(context, title, text))
        return
      }
      val intent = Intent(context, ExportService::class.java)
        .putExtra(EXTRA_TITLE, title)
        .putExtra(EXTRA_TEXT, text)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, ExportService::class.java))
    }

    private fun manager(context: Context) =
      context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun buildNotification(context: Context, title: String, text: String): Notification {
      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val channel = NotificationChannel(CHANNEL_ID, title.ifEmpty { "Export" }, NotificationManager.IMPORTANCE_LOW)
        manager(context).createNotificationChannel(channel)
        Notification.Builder(context, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
      }
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (launch != null) {
        val flags = android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
        builder.setContentIntent(android.app.PendingIntent.getActivity(context, 0, launch, flags))
      }
      return builder
        .setSmallIcon(android.R.drawable.stat_sys_upload)
        .setContentTitle(title)
        .setContentText(text)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .build()
    }
  }
}
