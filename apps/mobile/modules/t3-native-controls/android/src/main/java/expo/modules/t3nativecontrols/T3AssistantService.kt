package expo.modules.t3nativecontrols

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.speech.RecognitionService
import android.speech.SpeechRecognizer

internal const val ASSISTANT_GESTURE_ALIAS = "expo.modules.t3nativecontrols.AssistantGesture"

class T3AssistantService : VoiceInteractionService() {
  override fun onReady() {
    super.onReady()
    setDisabledShowContext(
      VoiceInteractionSession.SHOW_WITH_ASSIST or VoiceInteractionSession.SHOW_WITH_SCREENSHOT
    )
  }
}

class T3AssistantSessionService : VoiceInteractionSessionService() {
  override fun onNewSession(args: Bundle?): VoiceInteractionSession = AssistantSession(this)
}

private class AssistantSession(context: Context) : VoiceInteractionSession(context) {
  override fun onPrepareShow(args: Bundle?, showFlags: Int) {
    setUiEnabled(false)
  }

  override fun onShow(args: Bundle?, showFlags: Int) {
    val launch = Intent(Intent.ACTION_ASSIST)
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val byGesture = (showFlags and SHOW_SOURCE_ASSIST_GESTURE) != 0
    val locked = context.getSystemService(KeyguardManager::class.java).isKeyguardLocked
    if (byGesture && !locked) launch.setClassName(context, ASSISTANT_GESTURE_ALIAS)
    context.startActivity(launch)
    hide()
  }
}

class T3AssistantRecognitionService : RecognitionService() {
  override fun onStartListening(recognizerIntent: Intent, listener: Callback) {
    listener.error(SpeechRecognizer.ERROR_CLIENT)
  }

  override fun onStopListening(listener: Callback) = Unit

  override fun onCancel(listener: Callback) = Unit
}
