package fi.bensatutka.app.car

import android.text.SpannableString
import android.text.Spanned
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarColor
import androidx.car.app.model.CarLocation
import androidx.car.app.model.Distance
import androidx.car.app.model.DistanceSpan
import androidx.car.app.model.ItemList
import androidx.car.app.model.Metadata
import androidx.car.app.model.Place
import androidx.car.app.model.PlaceListMapTemplate
import androidx.car.app.model.PlaceMarker
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import fi.bensatutka.app.R
import fi.bensatutka.app.data.BensaTutkaRepository
import fi.bensatutka.app.data.CarFuelMode
import fi.bensatutka.app.data.LiveStationOffer
import fi.bensatutka.app.data.StationRanker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.util.Locale

/**
 * Main Android Auto screen using the official PlaceListMapTemplate for Fueling & EV Charging POI apps.
 * Displays up to 6 cheapest live stations around the car with map pins and 1-tap navigation handoff.
 */
class NearbyStationsCarScreen(carContext: CarContext) : Screen(carContext) {

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private var fuelMode: CarFuelMode = BensaTutkaRepository.getSavedFuelMode(carContext)
  private var offers: List<LiveStationOffer> = emptyList()
  private var loading: Boolean = true

  init {
    lifecycle.addObserver(object : androidx.lifecycle.DefaultLifecycleObserver {
      override fun onDestroy(owner: androidx.lifecycle.LifecycleOwner) {
        scope.cancel()
      }
    })
    loadStations(forceRefresh = false)
  }

  private fun loadStations(forceRefresh: Boolean) {
    loading = true
    invalidate()
    scope.launch {
      offers = runCatching {
        BensaTutkaRepository.fetchNearbyOffers(
          context = carContext,
          fuelMode = fuelMode,
          maxRadiusKm = 35.0,
          limit = 6,
          forceRefresh = forceRefresh
        )
      }.getOrDefault(emptyList())
      loading = false
      invalidate()
    }
  }

  override fun onGetTemplate(): Template {
    val isFi = Locale.getDefault().language == "fi"
    val title = carContext.getString(R.string.car_title_format, fuelMode.label(isFi))

    val actionStrip = ActionStrip.Builder()
      .addAction(
        Action.Builder()
          .setTitle(fuelMode.next().label(isFi))
          .setOnClickListener {
            fuelMode = fuelMode.next()
            BensaTutkaRepository.setSavedFuelMode(carContext, fuelMode)
            loadStations(forceRefresh = false)
          }
          .build()
      )
      .addAction(
        Action.Builder()
          .setTitle(carContext.getString(R.string.car_refresh))
          .setOnClickListener { loadStations(forceRefresh = true) }
          .build()
      )
      .build()

    val builder = PlaceListMapTemplate.Builder()
      .setTitle(title)
      .setHeaderAction(Action.APP_ICON)
      .setActionStrip(actionStrip)
      .setCurrentLocationEnabled(true)

    if (loading) {
      return builder.setLoading(true).build()
    }

    val listBuilder = ItemList.Builder()
      .setNoItemsMessage(carContext.getString(R.string.car_empty))

    offers.forEachIndexed { idx, offer ->
      val priceText = StationRanker.formatPrice(offer.priceEur, offer.fuelMode, isFi)
      val powerSuffix = if (offer.fuelMode.isEv && offer.powerKw > 0) " · ${offer.powerKw} kW" else ""
      val distanceObj = if (offer.distanceKm < 1.0) {
        Distance.create(offer.distanceKm * 1000.0, Distance.UNIT_METERS)
      } else {
        Distance.create(offer.distanceKm, Distance.UNIT_KILOMETERS)
      }
      val metaLine = SpannableString("  · ${offer.city.ifBlank { offer.address }}$powerSuffix").apply {
        setSpan(DistanceSpan.create(distanceObj), 0, 1, Spanned.SPAN_INCLUSIVE_INCLUSIVE)
      }

      val marker = PlaceMarker.Builder()
        .setColor(if (idx == 0) CarColor.GREEN else CarColor.PRIMARY)
        .setLabel("#${idx + 1}")
        .build()

      val place = Place.Builder(CarLocation.create(offer.lat, offer.lng))
        .setMarker(marker)
        .build()

      listBuilder.addItem(
        Row.Builder()
          .setTitle("$priceText · ${offer.name}")
          .addText(metaLine)
          .setBrowsable(true)
          .setMetadata(Metadata.Builder().setPlace(place).build())
          .setOnClickListener {
            screenManager.push(StationDetailCarScreen(carContext, offer))
          }
          .build()
      )
    }

    return builder.setItemList(listBuilder.build()).build()
  }
}
