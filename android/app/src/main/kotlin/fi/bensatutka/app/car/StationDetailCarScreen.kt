package fi.bensatutka.app.car

import android.content.Intent
import android.net.Uri
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.CarColor
import androidx.car.app.model.CarIcon
import androidx.car.app.model.Pane
import androidx.car.app.model.PaneTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.core.graphics.drawable.IconCompat
import fi.bensatutka.app.R
import fi.bensatutka.app.data.LiveStationOffer
import fi.bensatutka.app.data.StationRanker
import java.util.Locale

/**
 * Station detail screen on Android Auto with 1-tap turn-by-turn navigation handoff.
 */
class StationDetailCarScreen(
  carContext: CarContext,
  private val offer: LiveStationOffer
) : Screen(carContext) {

  override fun onGetTemplate(): Template {
    val isFi = Locale.getDefault().language == "fi"
    val priceText = StationRanker.formatPrice(offer.priceEur, offer.fuelMode, isFi)
    val distText = StationRanker.formatDistance(offer.distanceKm, isFi)
    val mins = StationRanker.estimateMinutes(offer.distanceKm)
    val powerInfo = if (offer.fuelMode.isEv && offer.powerKw > 0) " (${offer.powerKw} kW)" else ""

    val navAction = Action.Builder()
      .setTitle(carContext.getString(R.string.car_navigate))
      .setBackgroundColor(CarColor.PRIMARY)
      .setIcon(
        CarIcon.Builder(IconCompat.createWithResource(carContext, R.drawable.ic_navigate)).build()
      )
      .setOnClickListener {
        val label = Uri.encode(offer.name)
        val geoUri = Uri.parse("geo:${offer.lat},${offer.lng}?q=${offer.lat},${offer.lng}($label)")
        val intent = Intent(CarContext.ACTION_NAVIGATE, geoUri)
        runCatching { carContext.startCarApp(intent) }
      }
      .build()

    val pane = Pane.Builder()
      .addRow(
        Row.Builder()
          .setTitle(carContext.getString(R.string.car_price_label))
          .addText("${offer.fuelMode.label(isFi)}: $priceText$powerInfo")
          .build()
      )
      .addRow(
        Row.Builder()
          .setTitle(carContext.getString(R.string.car_distance_label))
          .addText("$distText · ~$mins min")
          .build()
      )
      .addRow(
        Row.Builder()
          .setTitle(carContext.getString(R.string.car_address_label))
          .addText(offer.address.ifBlank { offer.city })
          .build()
      )
      .addAction(navAction)
      .build()

    return PaneTemplate.Builder(pane)
      .setTitle(offer.name)
      .setHeaderAction(Action.BACK)
      .build()
  }
}
