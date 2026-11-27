const audio = createAlarmAudio();
audio.play().catch(err => console.warn('[SN Alarm] playback failed:', err && err.message));
