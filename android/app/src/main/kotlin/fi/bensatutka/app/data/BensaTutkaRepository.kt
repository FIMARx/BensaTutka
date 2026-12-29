package fi.bensatutka.app.data

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

object BensaTutkaRepository {
  private const val PRICES_URL = "https://bensatutka.fi/api/prices.json"
  private const val EV_URL = "https://bensatutka.fi/api/ev-chargers.json"
  private const val PREFS_NAME = "bensatutka_prefs"
  private const val KEY_FUEL = "selected_fuel"
  private const val KEY_LAST_LAT = "last_lat"
  private const val KEY_LAST_LNG = "last_lng"
  private const val DEFAULT_LAT = 60.1699
  private const val DEFAULT_LNG = 24.9384
  private const val CACHE_TTL_MS = 60_000L

  @Volatile
  private var catalogCache: Map<String, CatalogStation>? = null

  @Volatile
  private var pricesCache: Pair<Long, String>? = null

  @Volatile
  private var evCache: Pair<Long, String>? = null

  fun getSavedFuelMode(context: Context): CarFuelMode {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    return CarFuelMode.fromKey(prefs.getString(KEY_FUEL, CarFuelMode.PETROL_95.key))
  }

  fun setSavedFuelMode(context: Context, mode: CarFuelMode) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_FUEL, mode.key)
      .apply()
  }

  fun getBestKnownLocation(context: Context): Pair<Double, Double> {
    val hasFine = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.ACCESS_FINE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
    val hasCoarse = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.ACCESS_COARSE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED

    if (hasFine || hasCoarse) {
      val loc = readLastSystemLocation(context)
      if (loc != null) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          .edit()
          .putFloat(KEY_LAST_LAT, loc.latitude.toFloat())
          .putFloat(KEY_LAST_LNG, loc.longitude.toFloat())
          .apply()
        return loc.latitude to loc.longitude
      }
    }

    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val lat = prefs.getFloat(KEY_LAST_LAT, DEFAULT_LAT.toFloat()).toDouble()
    val lng = prefs.getFloat(KEY_LAST_LNG, DEFAULT_LNG.toFloat()).toDouble()
    return lat to lng
  }

  @SuppressLint("MissingPermission")
  private fun readLastSystemLocation(context: Context): Location? {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
    val providers = listOf(
      LocationManager.GPS_PROVIDER,
      LocationManager.NETWORK_PROVIDER,
      LocationManager.PASSIVE_PROVIDER
    )
    var best: Location? = null
    for (p in providers) {
      val candidate = runCatching { lm.getLastKnownLocation(p) }.getOrNull() ?: continue
      if (best == null || candidate.time > best.time) {
        best = candidate
      }
    }
    return best
  }

  private fun loadCatalog(context: Context): Map<String, CatalogStation> {
    catalogCache?.let { return it }
    val raw = context.assets.open("stations_fi.json").bufferedReader().use { it.readText() }
    val parsed = StationRanker.parseCatalog(raw)
    catalogCache = parsed
    return parsed
  }

  private fun httpGet(urlStr: String): String {
    val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
      requestMethod = "GET"
      connectTimeout = 8_000
      readTimeout = 10_000
      setRequestProperty("Accept", "application/json")
      setRequestProperty("User-Agent", "BensaTutka-Android/1.0 (+https://bensatutka.fi)")
    }
    try {
      val code = conn.responseCode
      if (code !in 200..299) throw IllegalStateException("HTTP $code")
      return BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
    } finally {
      conn.disconnect()
    }
  }

  suspend fun fetchNearbyOffers(
    context: Context,
    fuelMode: CarFuelMode,
    maxRadiusKm: Double = 35.0,
    limit: Int = 6,
    forceRefresh: Boolean = false
  ): List<LiveStationOffer> = withContext(Dispatchers.IO) {
    val (lat, lng) = getBestKnownLocation(context)
    val now = System.currentTimeMillis()

    if (fuelMode.isEv) {
      val cached = evCache
      val json = if (!forceRefresh && cached != null && now - cached.first < CACHE_TTL_MS) {
        cached.second
      } else {
        httpGet(EV_URL).also { evCache = now to it }
      }
      StationRanker.rankEvOffers(json, fuelMode, lat, lng, maxRadiusKm, limit)
    } else {
      val catalog = loadCatalog(context)
      val cached = pricesCache
      val json = if (!forceRefresh && cached != null && now - cached.first < CACHE_TTL_MS) {
        cached.second
      } else {
        httpGet(PRICES_URL).also { pricesCache = now to it }
      }
      StationRanker.rankFuelOffers(json, catalog, fuelMode, lat, lng, maxRadiusKm, limit)
    }
  }
}
