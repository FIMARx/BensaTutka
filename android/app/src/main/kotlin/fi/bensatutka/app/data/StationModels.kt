package fi.bensatutka.app.data

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

enum class CarFuelMode(
  val key: String,
  val labelFi: String,
  val labelEn: String,
  val apiFuel: String,
  val isEv: Boolean,
  val isAc: Boolean = false
) {
  PETROL_95("95E10", "95E10", "95E10", "95E10", false),
  PETROL_98("98E5", "98E5", "98E5", "98E5", false),
  DIESEL("diesel", "Diesel", "Diesel", "diesel", false),
  EV_DC("EV_DC", "Sähkö DC", "EV DC", "EV", true, false),
  EV_AC("EV_AC", "Sähkö AC", "EV AC", "EV", true, true);

  fun label(isFi: Boolean): String = if (isFi) labelFi else labelEn

  fun next(): CarFuelMode {
    val all = entries
    return all[(ordinal + 1) % all.size]
  }

  companion object {
    fun fromKey(key: String?): CarFuelMode =
      entries.firstOrNull { it.key == key } ?: PETROL_95
  }
}

data class CatalogStation(
  val id: String,
  val name: String,
  val brand: String,
  val city: String,
  val address: String,
  val lat: Double,
  val lng: Double
)

data class LiveStationOffer(
  val id: String,
  val name: String,
  val brand: String,
  val city: String,
  val address: String,
  val lat: Double,
  val lng: Double,
  val priceEur: Double,
  val distanceKm: Double,
  val fuelMode: CarFuelMode,
  val updatedAt: String,
  val powerKw: Int = 0,
  val reporterTag: String? = null
)

object StationRanker {
  private const val EARTH_RADIUS_KM = 6371.0

  fun haversineKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
    val dLat = Math.toRadians(lat2 - lat1)
    val dLng = Math.toRadians(lng2 - lng1)
    val a =
      sin(dLat / 2) * sin(dLat / 2) +
        cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
        sin(dLng / 2) * sin(dLng / 2)
    return 2 * EARTH_RADIUS_KM * atan2(sqrt(a), sqrt((1.0 - a).coerceAtLeast(0.0)))
  }

  fun estimateMinutes(distanceKm: Double): Int =
    ((distanceKm * 1.24 / 52.0) * 60.0).roundToInt().coerceAtLeast(1)

  fun formatPrice(priceEur: Double, fuelMode: CarFuelMode, isFi: Boolean): String {
    val unit = if (fuelMode.isEv) "€/kWh" else "€/L"
    val locale = if (isFi) Locale("fi", "FI") else Locale.US
    return String.format(locale, "%.3f %s", priceEur, unit)
  }

  fun formatDistance(distanceKm: Double, isFi: Boolean): String {
    val locale = if (isFi) Locale("fi", "FI") else Locale.US
    return if (distanceKm < 1.0) {
      "${(distanceKm * 1000).roundToInt()} m"
    } else {
      String.format(locale, "%.1f km", distanceKm)
    }
  }

  fun parseCatalog(jsonText: String): Map<String, CatalogStation> {
    val arr = JSONArray(jsonText)
    val map = HashMap<String, CatalogStation>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val id = o.optString("i")
      val name = o.optString("n")
      if (id.isBlank() || name.isBlank()) continue
      map[id] = CatalogStation(
        id = id,
        name = name,
        brand = o.optString("b", "Other"),
        city = o.optString("c", ""),
        address = o.optString("a", ""),
        lat = o.optDouble("la", 0.0),
        lng = o.optDouble("ln", 0.0)
      )
    }
    return map
  }

  fun rankFuelOffers(
    pricesJson: String,
    catalog: Map<String, CatalogStation>,
    fuelMode: CarFuelMode,
    userLat: Double,
    userLng: Double,
    maxRadiusKm: Double = 35.0,
    limit: Int = 6
  ): List<LiveStationOffer> {
    val root = JSONObject(pricesJson)
    val rows = root.optJSONArray("rows") ?: return emptyList()
    val results = ArrayList<LiveStationOffer>()

    for (i in 0 until rows.length()) {
      val row = rows.optJSONObject(i) ?: continue
      if (row.optString("fuel_type") != fuelMode.apiFuel) continue
      if (row.optString("status", "ok") == "disputed") continue
      if (row.optInt("flags", 0) >= 2) continue
      val price = row.optDouble("price", Double.NaN)
      if (!price.isFinite() || price < 0.8 || price > 3.5) continue

      val stationId = row.optString("station_id")
      val station = catalog[stationId] ?: continue
      val dist = haversineKm(userLat, userLng, station.lat, station.lng)
      if (dist > maxRadiusKm) continue

      val handle = row.optString("reporter_handle", "").takeIf { it.isNotBlank() && it != "null" }
      val isGuest = row.optBoolean("is_guest", false)
      val reporterTag = when {
        handle != null -> "@$handle"
        isGuest -> "guest"
        else -> null
      }

      results.add(
        LiveStationOffer(
          id = station.id,
          name = station.name,
          brand = station.brand,
          city = station.city,
          address = station.address.ifBlank { station.city },
          lat = station.lat,
          lng = station.lng,
          priceEur = price,
          distanceKm = dist,
          fuelMode = fuelMode,
          updatedAt = row.optString("checked_at", row.optString("updated_at", "")),
          reporterTag = reporterTag
        )
      )
    }

    return results
      .sortedWith(compareBy<LiveStationOffer> { it.priceEur }.thenBy { it.distanceKm })
      .take(limit)
  }

  fun rankEvOffers(
    evJson: String,
    fuelMode: CarFuelMode,
    userLat: Double,
    userLng: Double,
    maxRadiusKm: Double = 35.0,
    limit: Int = 6
  ): List<LiveStationOffer> {
    val root = JSONObject(evJson)
    val rows = root.optJSONArray("rows") ?: return emptyList()
    val results = ArrayList<LiveStationOffer>()

    for (i in 0 until rows.length()) {
      val row = rows.optJSONObject(i) ?: continue
      val lat = row.optDouble("lat", Double.NaN)
      val lng = row.optDouble("lng", Double.NaN)
      if (!lat.isFinite() || !lng.isFinite()) continue

      val powerKw = if (fuelMode.isAc) row.optInt("acMaxKw", 0) else row.optInt("maxKw", 0)
      if (fuelMode.isAc && powerKw < 11) continue
      if (!fuelMode.isAc && powerKw < 20) continue

      val priceKey = if (fuelMode.isAc) "acPrice" else "dcPrice"
      if (row.isNull(priceKey)) continue
      val price = row.optDouble(priceKey, Double.NaN)
      if (!price.isFinite() || price < 0.05 || price > 2.5) continue

      val dist = haversineKm(userLat, userLng, lat, lng)
      if (dist > maxRadiusKm) continue

      val name = row.optString("name").ifBlank { row.optString("operator", "EV") }
      val city = row.optString("city", "")
      val address = row.optString("address", "").ifBlank { city }

      results.add(
        LiveStationOffer(
          id = row.optString("id"),
          name = name,
          brand = row.optString("operator", row.optString("brand", "EV")),
          city = city,
          address = address,
          lat = lat,
          lng = lng,
          priceEur = price,
          distanceKm = dist,
          fuelMode = fuelMode,
          updatedAt = row.optString("updatedAt", ""),
          powerKw = powerKw,
          reporterTag = "Fintraffic Live"
        )
      )
    }

    return results
      .sortedWith(compareBy<LiveStationOffer> { it.priceEur }.thenBy { it.distanceKm })
      .take(limit)
  }
}
