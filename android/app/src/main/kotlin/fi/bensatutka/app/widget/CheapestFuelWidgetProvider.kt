package fi.bensatutka.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import fi.bensatutka.app.MainActivity
import fi.bensatutka.app.R
import fi.bensatutka.app.data.BensaTutkaRepository
import fi.bensatutka.app.data.CarFuelMode
import fi.bensatutka.app.data.StationRanker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.util.Locale

/**
 * Native Android home-screen widget displaying the cheapest fuel or EV charging price within 10 km.
 */
class CheapestFuelWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    refreshAsync(context, appWidgetManager, appWidgetIds, forceRefresh = false)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    val action = intent.action ?: return
    if (action == ACTION_REFRESH || action == ACTION_CYCLE_FUEL) {
      if (action == ACTION_CYCLE_FUEL) {
        val next = BensaTutkaRepository.getSavedFuelMode(context).next()
        BensaTutkaRepository.setSavedFuelMode(context, next)
      }
      val mgr = AppWidgetManager.getInstance(context)
      val ids = mgr.getAppWidgetIds(ComponentName(context, CheapestFuelWidgetProvider::class.java))
      if (ids.isNotEmpty()) {
        refreshAsync(context, mgr, ids, forceRefresh = action == ACTION_REFRESH)
      }
    }
  }

  private fun refreshAsync(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
    forceRefresh: Boolean
  ) {
    val pending = goAsync()
    CoroutineScope(Dispatchers.IO).launch {
      try {
        val isFi = Locale.getDefault().language == "fi"
        val fuelMode = BensaTutkaRepository.getSavedFuelMode(context)
        val best = runCatching {
          BensaTutkaRepository.fetchNearbyOffers(
            context = context,
            fuelMode = fuelMode,
            maxRadiusKm = 15.0,
            limit = 1,
            forceRefresh = forceRefresh
          ).firstOrNull()
        }.getOrNull()

        for (widgetId in appWidgetIds) {
          val views = RemoteViews(context.packageName, R.layout.widget_cheapest_fuel)
          views.setTextViewText(R.id.widgetFuelPill, fuelMode.label(isFi))

          if (best != null) {
            val priceNum = StationRanker.formatPrice(best.priceEur, fuelMode, isFi)
            val dist = StationRanker.formatDistance(best.distanceKm, isFi)
            val mins = StationRanker.estimateMinutes(best.distanceKm)
            views.setTextViewText(R.id.widgetStationName, best.name)
            views.setTextViewText(R.id.widgetPrice, priceNum.substringBefore(" "))
            val suffix = if (fuelMode.isEv) "€/kWh" else "€/L"
            views.setTextViewText(R.id.widgetStationMeta, "$suffix · $dist · $mins min")
          } else {
            views.setTextViewText(R.id.widgetStationName, context.getString(R.string.widget_empty))
            views.setTextViewText(R.id.widgetPrice, "—")
            views.setTextViewText(R.id.widgetStationMeta, context.getString(R.string.widget_tap_open))
          }

          val openUrl = if (best != null) {
            "https://bensatutka.fi/asema/${best.id}?fuel=${fuelMode.apiFuel}"
          } else {
            MainActivity.BASE_URL
          }
          val openIntent = Intent(context, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_URL, openUrl)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
          }
          views.setOnClickPendingIntent(
            R.id.widgetRoot,
            PendingIntent.getActivity(
              context,
              widgetId,
              openIntent,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
          )

          val cycleIntent = Intent(context, CheapestFuelWidgetProvider::class.java).apply {
            action = ACTION_CYCLE_FUEL
          }
          views.setOnClickPendingIntent(
            R.id.widgetFuelPill,
            PendingIntent.getBroadcast(
              context,
              101,
              cycleIntent,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
          )

          val refreshIntent = Intent(context, CheapestFuelWidgetProvider::class.java).apply {
            action = ACTION_REFRESH
          }
          views.setOnClickPendingIntent(
            R.id.widgetRefreshButton,
            PendingIntent.getBroadcast(
              context,
              102,
              refreshIntent,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
          )

          appWidgetManager.updateAppWidget(widgetId, views)
        }
      } finally {
        pending.finish()
      }
    }
  }

  companion object {
    const val ACTION_REFRESH = "fi.bensatutka.app.ACTION_WIDGET_REFRESH"
    const val ACTION_CYCLE_FUEL = "fi.bensatutka.app.ACTION_WIDGET_CYCLE_FUEL"
  }
}
