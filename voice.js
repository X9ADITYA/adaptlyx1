const VOICE_LANGUAGES = ["en-IN", "hi-IN", "mr-IN"];
const languageParameter = new URLSearchParams(location.search).get("lang");
const voiceLanguage = VOICE_LANGUAGES.includes(languageParameter) ? languageParameter : "en-IN";
const status = document.getElementById("voice-status");
const transcriptOutput = document.getElementById("transcript");
const stopButton = document.getElementById("stop-button");
const retryButton = document.getElementById("retry-button");

let recognition = null;
let transcript = "";
let recognitionError = "";
let transcriptSent = false;

function showVoiceError(error) {
  if (error === "not-allowed" || error === "permission-denied") {
    return "Microphone access was blocked. Allow microphone access in Chrome settings, then try again.";
  }
  if (error === "audio-capture") {
    return "No microphone was found. Connect a microphone or type your request in Adaptlyx.";
  }
  if (error === "no-speech") {
    return "No speech was detected. Try again or type your request in Adaptlyx.";
  }
  if (error === "network") {
    return "Voice recognition needs a network connection. You can type your request in Adaptlyx.";
  }
  return "Voice recognition is unavailable here. You can type your request in Adaptlyx.";
}

function setListening(listening) {
  stopButton.disabled = !listening;
}

function sendTranscript() {
  if (transcriptSent || !transcript.trim()) {
    return;
  }
  transcriptSent = true;
  status.textContent = "Sending the transcript back to Adaptlyx…";

  chrome.runtime.sendMessage({
    type: "VOICE_TRANSCRIPT",
    transcript: transcript.trim()
  }).then((response) => {
    if (!response || !response.success) {
      status.textContent = response && response.message
        ? response.message
        : "Could not return the transcript to Adaptlyx. Try again or type your request.";
      retryButton.hidden = false;
      return;
    }
    status.textContent = "Transcript received. Reopen the Adaptlyx popup to continue.";
  }).catch((error) => {
    status.textContent = `Could not return the transcript: ${error.message}. You can type your request instead.`;
    retryButton.hidden = false;
  });
}

function startRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    status.textContent = "Voice recognition is not supported in this browser. You can type your request in Adaptlyx.";
    retryButton.hidden = false;
    return;
  }

  transcript = "";
  recognitionError = "";
  transcriptSent = false;
  transcriptOutput.textContent = "";

  try {
    recognition = new SpeechRecognition();
    recognition.lang = voiceLanguage;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onstart = () => {
      setListening(true);
      status.textContent = "Listening… Speak your request.";
    };
    recognition.onresult = (event) => {
      transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join(" ")
        .trim();
      transcriptOutput.textContent = transcript;
    };
    recognition.onerror = (event) => {
      recognitionError = event.error || "unknown";
      status.textContent = showVoiceError(recognitionError);
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      recognition = null;
      if (recognitionError) {
        retryButton.hidden = false;
      } else if (transcript.trim()) {
        sendTranscript();
      } else {
        status.textContent = showVoiceError("no-speech");
        retryButton.hidden = false;
      }
    };
    retryButton.hidden = true;
    recognition.start();
  } catch (error) {
    recognition = null;
    setListening(false);
    status.textContent = showVoiceError(error.name === "NotAllowedError" ? "not-allowed" : "unknown");
    retryButton.hidden = false;
  }
}

stopButton.addEventListener("click", () => {
  if (recognition) {
    recognition.stop();
    status.textContent = "Finishing voice capture…";
  }
});

retryButton.addEventListener("click", startRecognition);
startRecognition();
