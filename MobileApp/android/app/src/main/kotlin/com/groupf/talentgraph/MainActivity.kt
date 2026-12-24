package com.groupf.talentgraph

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val lifecycleChannel = "com.groupf.talentgraph/app_lifecycle"
    private val appIconChannel = "com.groupf.talentgraph/app_icon"

    private fun isInLockTask(): Boolean {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
        } else {
            @Suppress("DEPRECATION")
            am.isInLockTaskMode
        }
    }

    private fun setPremiumIcon(isPremium: Boolean): Boolean {
        val pm = applicationContext.packageManager
        val defaultAlias = ComponentName(
            applicationContext,
            "com.groupf.talentgraph.MainActivityDefault",
        )
        val premiumAlias = ComponentName(
            applicationContext,
            "com.groupf.talentgraph.MainActivityPremium",
        )

        val target = if (isPremium) premiumAlias else defaultAlias
        val other = if (isPremium) defaultAlias else premiumAlias

        val targetState = pm.getComponentEnabledSetting(target)
        val otherState = pm.getComponentEnabledSetting(other)

        val targetAlreadyEnabled = if (target == defaultAlias) {
            targetState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
                targetState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
        } else {
            targetState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        }
        val otherAlreadyDisabled = if (other == premiumAlias) {
            otherState == PackageManager.COMPONENT_ENABLED_STATE_DISABLED ||
                otherState == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
        } else {
            otherState == PackageManager.COMPONENT_ENABLED_STATE_DISABLED
        }

        if (targetAlreadyEnabled && otherAlreadyDisabled) {
            return false
        }

        // Enable target alias first so the launcher icon never disappears transiently.
        pm.setComponentEnabledSetting(
            target,
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            PackageManager.DONT_KILL_APP,
        )
        pm.setComponentEnabledSetting(
            other,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP,
        )
        return true
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, lifecycleChannel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "moveTaskToBack" -> {
                        moveTaskToBack(true)
                        result.success(true)
                    }
                    "startLockTask" -> {
                        try {
                            if (!isInLockTask()) {
                                startLockTask()
                            }
                            result.success(true)
                        } catch (_: Throwable) {
                            result.success(false)
                        }
                    }
                    "stopLockTask" -> {
                        try {
                            if (isInLockTask()) {
                                stopLockTask()
                            }
                            result.success(true)
                        } catch (_: Throwable) {
                            result.success(false)
                        }
                    }
                    else -> result.notImplemented()
                }
            }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, appIconChannel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setPremiumIcon" -> {
                        val isPremium = call.argument<Boolean>("isPremium") ?: false
                        try {
                            val changed = setPremiumIcon(isPremium)
                            result.success(changed)
                        } catch (_: Throwable) {
                            result.success(false)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }
}
