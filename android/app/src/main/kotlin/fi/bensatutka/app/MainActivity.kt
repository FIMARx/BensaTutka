package fi.bensatutka.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.speech.RecognizerIntent
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.ProgressBar
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : AppCompatActivity() {

  private lateinit var webView: WebView
  private lateinit var loadingBar: ProgressBar
  private lateinit var offlineView: View

  private var pendingGeoOrigin: String? = null
  private var pendingGeoCallback: GeolocationPermissions.Callback? = null
  private var pendingWebPermission: PermissionRequest? = null
  private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
  private var pendingFileChooserParams: WebChromeClient.FileChooserParams? = null
  private var pendingCameraUri: Uri? = null
  private var pendingCameraFile: File? = null

  private val locationPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
      val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
        grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
      pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
      pendingGeoCallback = null
      pendingGeoOrigin = null
    }

  private val mediaPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
      val req = pendingWebPermission
      pendingWebPermission = null
      if (req != null) {
        val allowed = req.resources.filter { res ->
          when (res) {
            PermissionRequest.RESOURCE_VIDEO_CAPTURE -> grants[Manifest.permission.CAMERA] == true
            PermissionRequest.RESOURCE_AUDIO_CAPTURE -> grants[Manifest.permission.RECORD_AUDIO] == true
            else -> false
          }
        }
        if (allowed.isNotEmpty()) req.grant(allowed.toTypedArray()) else req.deny()
      }
    }

  private val fileChooserLauncher =
    registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
      val cb = fileChooserCallback
      fileChooserCallback = null
      pendingFileChooserParams = null
      val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
      cb?.onReceiveValue(uris)
    }

  private val takePictureLauncher =
    registerForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
      val cb = fileChooserCallback
      val uri = pendingCameraUri
      val file = pendingCameraFile
      fileChooserCallback = null
      pendingFileChooserParams = null
      pendingCameraUri = null
      pendingCameraFile = null
      if (saved && uri != null) {
        cb?.onReceiveValue(arrayOf(uri))
      } else {
        file?.delete()
        cb?.onReceiveValue(null)
      }
    }

  private val cameraCapturePermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) {
        launchNativeCameraCapture()
      } else {
        launchFallbackFilePicker()
      }
    }

  private val speechRecognizerLauncher =
    registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
      if (result.resultCode == Activity.RESULT_OK) {
        val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS).orEmpty()
        deliverAndroidVoiceResult(matches)
      } else {
        deliverAndroidVoiceError("cancelled")
      }
    }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(R.layout.activity_main)

    val root = findViewById<View>(R.id.rootContainer)
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      insets
    }

    webView = findViewById(R.id.webView)
    loadingBar = findViewById(R.id.loadingBar)
    offlineView = findViewById(R.id.offlineView)

    findViewById<Button>(R.id.retryButton).setOnClickListener {
      offlineView.visibility = View.GONE
      webView.visibility = View.VISIBLE
      webView.reload()
    }

    webView.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      setGeolocationEnabled(true)
      mediaPlaybackRequiresUserGesture = false
      mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
      allowFileAccess = false
      allowContentAccess = true
      userAgentString = "$userAgentString BensaTutkaAndroid/1.0"
    }

    webView.addJavascriptInterface(AndroidVoiceBridge(), "BensaTutkaAndroidVoice")

    webView.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val uri = request.url ?: return false
        val host = uri.host?.lowercase().orEmpty()
        if (uri.scheme == "https" && (host == "bensatutka.fi" || host == "www.bensatutka.fi")) {
          return false
        }
        return openExternalIntent(uri)
      }

      override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError
      ) {
        if (request.isForMainFrame) {
          webView.visibility = View.GONE
          offlineView.visibility = View.VISIBLE
        }
      }

      override fun onPageFinished(view: WebView, url: String?) {
        loadingBar.visibility = View.GONE
      }
    }

    webView.webChromeClient = object : WebChromeClient() {
      override fun onProgressChanged(view: WebView, newProgress: Int) {
        if (newProgress in 1..99) {
          loadingBar.visibility = View.VISIBLE
          loadingBar.progress = newProgress
        } else {
          loadingBar.visibility = View.GONE
        }
      }

      override fun onGeolocationPermissionsShowPrompt(
        origin: String,
        callback: GeolocationPermissions.Callback
      ) {
        if (!isTrustedOrigin(origin)) {
          callback.invoke(origin, false, false)
          return
        }
        val hasFine = ContextCompat.checkSelfPermission(
          this@MainActivity,
          Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        if (hasFine) {
          callback.invoke(origin, true, false)
        } else {
          pendingGeoOrigin = origin
          pendingGeoCallback = callback
          locationPermissionLauncher.launch(
            arrayOf(
              Manifest.permission.ACCESS_FINE_LOCATION,
              Manifest.permission.ACCESS_COARSE_LOCATION
            )
          )
        }
      }

      override fun onPermissionRequest(request: PermissionRequest) {
        if (!isTrustedOrigin(request.origin.toString())) {
          request.deny()
          return
        }
        val needed = mutableListOf<String>()
        for (r in request.resources) {
          if (r == PermissionRequest.RESOURCE_VIDEO_CAPTURE) needed.add(Manifest.permission.CAMERA)
          if (r == PermissionRequest.RESOURCE_AUDIO_CAPTURE) needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isEmpty()) {
          request.deny()
          return
        }
        pendingWebPermission = request
        mediaPermissionLauncher.launch(needed.toTypedArray())
      }

      override fun onShowFileChooser(
        webView: WebView,
        filePathCallback: ValueCallback<Array<Uri>>,
        fileChooserParams: FileChooserParams
      ): Boolean {
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = filePathCallback
        pendingFileChooserParams = fileChooserParams

        if (isImageCaptureRequest(fileChooserParams)) {
          val hasCamera = ContextCompat.checkSelfPermission(
            this@MainActivity,
            Manifest.permission.CAMERA
          ) == PackageManager.PERMISSION_GRANTED
          if (hasCamera) {
            return launchNativeCameraCapture()
          }
          cameraCapturePermissionLauncher.launch(Manifest.permission.CAMERA)
          return true
        }

        return launchFallbackFilePicker()
      }
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (webView.canGoBack()) {
          webView.goBack()
        } else {
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
        }
      }
    })

    val startUrl = resolveStartUrl(intent)
    if (savedInstanceState == null) {
      webView.loadUrl(startUrl)
    } else {
      webView.restoreState(savedInstanceState)
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    val url = resolveStartUrl(intent)
    if (url != BASE_URL || intent.data != null) {
      offlineView.visibility = View.GONE
      webView.visibility = View.VISIBLE
      webView.loadUrl(url)
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    webView.saveState(outState)
  }

  private fun isImageCaptureRequest(params: WebChromeClient.FileChooserParams): Boolean {
    if (!params.isCaptureEnabled) return false
    val types = params.acceptTypes
    if (types.isEmpty()) return true
    return types.any { raw ->
      val t = raw.trim().lowercase()
      t.isEmpty() || t == "*/*" || t.startsWith("image/")
    }
  }

  private fun launchNativeCameraCapture(): Boolean {
    return runCatching {
      val dir = File(cacheDir, "camera_captures").apply { mkdirs() }
      val cutoff = System.currentTimeMillis() - 60 * 60 * 1000L
      dir.listFiles()?.forEach { old ->
        if (old.lastModified() < cutoff) old.delete()
      }
      val photoFile = File.createTempFile("pylon_", ".jpg", dir)
      val photoUri = FileProvider.getUriForFile(this, "$packageName.fileprovider", photoFile)
      pendingCameraFile = photoFile
      pendingCameraUri = photoUri
      takePictureLauncher.launch(photoUri)
      true
    }.getOrElse {
      pendingCameraFile?.delete()
      pendingCameraFile = null
      pendingCameraUri = null
      launchFallbackFilePicker()
    }
  }

  private fun launchFallbackFilePicker(): Boolean {
    val params = pendingFileChooserParams
    pendingFileChooserParams = null
    if (params == null) {
      fileChooserCallback?.onReceiveValue(null)
      fileChooserCallback = null
      return false
    }
    return runCatching {
      fileChooserLauncher.launch(params.createIntent())
      true
    }.getOrElse {
      fileChooserCallback?.onReceiveValue(null)
      fileChooserCallback = null
      false
    }
  }

  private fun isTrustedOrigin(origin: String): Boolean =
    origin.startsWith("https://bensatutka.fi") || origin.startsWith("https://www.bensatutka.fi")

  private fun hasNativeSpeechRecognizer(): Boolean {
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    return intent.resolveActivity(packageManager) != null
  }

  private fun deliverAndroidVoiceResult(matches: List<String>) {
    runOnUiThread {
      if (!isTrustedOrigin(webView.url.orEmpty())) return@runOnUiThread
      val json = JSONArray(matches).toString()
      webView.evaluateJavascript("window.__btAndroidVoiceResult && window.__btAndroidVoiceResult($json);", null)
    }
  }

  private fun deliverAndroidVoiceError(code: String) {
    runOnUiThread {
      if (!isTrustedOrigin(webView.url.orEmpty())) return@runOnUiThread
      val quoted = JSONObject.quote(code)
      webView.evaluateJavascript("window.__btAndroidVoiceError && window.__btAndroidVoiceError($quoted);", null)
    }
  }

  private inner class AndroidVoiceBridge {
    @JavascriptInterface
    fun isAvailable(): Boolean = hasNativeSpeechRecognizer()

    @JavascriptInterface
    fun startListening(langTag: String?) {
      runOnUiThread {
        if (!isTrustedOrigin(webView.url.orEmpty())) return@runOnUiThread
        val safeLang = if (langTag == "en-US") "en-US" else "fi-FI"
        val prompt = if (safeLang == "fi-FI") {
          "Sano polttoaine ja hinta (esim. diesel 2 euroa 15 senttiä)"
        } else {
          "Say fuel and price (e.g. diesel 2.15 or 95 1.899)"
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, safeLang)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, safeLang)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
          putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
        }
        runCatching {
          speechRecognizerLauncher.launch(intent)
        }.onFailure {
          deliverAndroidVoiceError("not-allowed")
        }
      }
    }

    @JavascriptInterface
    fun stopListening() {
      // RecognizerIntent finishes automatically when the driver pauses or dismisses the system sheet.
    }
  }

  private fun resolveStartUrl(intent: Intent?): String {
    val deepUrl = intent?.getStringExtra(EXTRA_URL)
    if (deepUrl != null && isTrustedOrigin(deepUrl)) return deepUrl
    val dataUri = intent?.data
    if (dataUri != null && dataUri.scheme == "https") {
      val host = dataUri.host?.lowercase().orEmpty()
      if (host == "bensatutka.fi" || host == "www.bensatutka.fi") {
        return dataUri.toString()
      }
    }
    return BASE_URL
  }

  private fun openExternalIntent(uri: Uri): Boolean {
    return runCatching {
      startActivity(Intent(Intent.ACTION_VIEW, uri))
      true
    }.getOrDefault(false)
  }

  companion object {
    const val BASE_URL = "https://bensatutka.fi/"
    const val EXTRA_URL = "extra_url"
  }
}
