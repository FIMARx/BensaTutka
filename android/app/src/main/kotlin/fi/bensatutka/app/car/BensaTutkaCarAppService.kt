package fi.bensatutka.app.car

import android.content.Intent
import androidx.car.app.CarAppService
import androidx.car.app.R as CarAppR
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.validation.HostValidator
import fi.bensatutka.app.BuildConfig

/**
 * Official Android Auto Car App Service (POI category: Fueling & EV Charging).
 */
class BensaTutkaCarAppService : CarAppService() {

  override fun createHostValidator(): HostValidator {
    return if (BuildConfig.DEBUG) {
      HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
    } else {
      HostValidator.Builder(applicationContext)
        .addAllowedHosts(CarAppR.array.hosts_allowlist_sample)
        .build()
    }
  }

  override fun onCreateSession(): Session {
    return object : Session() {
      override fun onCreateScreen(intent: Intent): Screen {
        return NearbyStationsCarScreen(carContext)
      }
    }
  }
}
