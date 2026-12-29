package fi.bensatutka.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class StationModelsTest {

  private val sampleCatalogJson = """
    [
      {"i":"st1-1","n":"St1 Espoo Kauklahti","b":"St1","c":"Espoo","a":"Räävelintie 1","la":60.190,"ln":24.600},
      {"i":"abc-1","n":"ABC Espoo Nihtisilta","b":"ABC","c":"Espoo","a":"Nihtisillankuja 1","la":60.215,"ln":24.750},
      {"i":"far-1","n":"Neste Oulu","b":"Neste","c":"Oulu","a":"Oulu","la":65.012,"ln":25.465}
    ]
  """.trimIndent()

  private val samplePricesJson = """
    {
      "rows": [
        {"station_id":"st1-1","fuel_type":"95E10","price":1.942,"status":"ok","flags":0,"updated_at":"2026-12-29T17:00:00Z","reporter_handle":"FIMARx","is_guest":false},
        {"station_id":"abc-1","fuel_type":"95E10","price":1.999,"status":"ok","flags":0,"updated_at":"2026-12-29T17:00:00Z","is_guest":true},
        {"station_id":"far-1","fuel_type":"95E10","price":1.800,"status":"ok","flags":0,"updated_at":"2026-12-29T17:00:00Z"}
      ]
    }
  """.trimIndent()

  private val sampleEvJson = """
    {
      "rows": [
        {"id":"ev-1","name":"ABC-lataus Prisma","operator":"ABC-lataus","city":"Espoo","address":"Espoo","lat":60.20,"lng":24.65,"maxKw":300,"acMaxKw":22,"dcPrice":0.300,"acPrice":0.200,"updatedAt":"2026-12-29T17:00:00Z"},
        {"id":"ev-2","name":"K-Lataus Iso Omena","operator":"K-Lataus","city":"Espoo","address":"Espoo","lat":60.16,"lng":24.74,"maxKw":200,"acMaxKw":22,"dcPrice":0.350,"acPrice":0.180,"updatedAt":"2026-12-29T17:00:00Z"}
      ]
    }
  """.trimIndent()

  @Test
  fun ranksNearbyFuelOffersCheapestFirstAndFiltersFarStations() {
    val catalog = StationRanker.parseCatalog(sampleCatalogJson)
    val ranked = StationRanker.rankFuelOffers(
      pricesJson = samplePricesJson,
      catalog = catalog,
      fuelMode = CarFuelMode.PETROL_95,
      userLat = 60.19,
      userLng = 24.61,
      maxRadiusKm = 35.0
    )
    assertEquals(2, ranked.size)
    assertEquals("st1-1", ranked[0].id)
    assertEquals("@FIMARx", ranked[0].reporterTag)
    assertEquals("abc-1", ranked[1].id)
    assertEquals("guest", ranked[1].reporterTag)
  }

  @Test
  fun ranksEvDcAndAcSeparatelyByPrice() {
    val dc = StationRanker.rankEvOffers(sampleEvJson, CarFuelMode.EV_DC, 60.19, 24.65)
    assertEquals("ev-1", dc.first().id)
    assertEquals(300, dc.first().powerKw)

    val ac = StationRanker.rankEvOffers(sampleEvJson, CarFuelMode.EV_AC, 60.19, 24.65)
    assertEquals("ev-2", ac.first().id)
    assertEquals(0.180, ac.first().priceEur, 0.0001)
  }

  @Test
  fun formatsFinnishAndEnglishPricesAndDistances() {
    assertEquals("1,942 €/L", StationRanker.formatPrice(1.942, CarFuelMode.PETROL_95, isFi = true))
    assertEquals("0.300 €/kWh", StationRanker.formatPrice(0.300, CarFuelMode.EV_DC, isFi = false))
    assertTrue(StationRanker.haversineKm(60.17, 24.94, 61.50, 23.76) in 155.0..170.0)
  }
}
