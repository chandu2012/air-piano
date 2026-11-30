import {
    FilesetResolver,
    HandLandmarker
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";


// ======================================================
// 1. HTML ELEMENTS
// ======================================================

const keyboard = document.querySelector("#keyboard");

const pianoKeys = keyboard
    ? [...keyboard.querySelectorAll("[data-note]")]
    : [];

const currentNote = document.querySelector("#currentNote");
const frequencyDisplay = document.querySelector("#frequency");
const message = document.querySelector("#message");

const cameraVideo = document.querySelector("#cameraVideo");
const startCameraButton = document.querySelector("#startCamera");
const stopCameraButton = document.querySelector("#stopCamera");

const cameraStatus = document.querySelector("#cameraStatus");
const cameraMessage = document.querySelector("#cameraMessage");

const handCanvas = document.querySelector("#handCanvas");
const trackingHud = document.querySelector("#trackingHud");

const handContext = handCanvas
    ? handCanvas.getContext("2d")
    : null;


// ======================================================
// 2. AUDIO VARIABLES
// ======================================================

let audioContext = null;
let oscillator = null;
let gainNode = null;

let audioInitialized = false;

let currentFrequency = null;
let voiceId = 0;


// ======================================================
// 3. AUDIO INITIALIZATION
// ======================================================

async function initializeAudio() {

    if (!audioContext) {

        audioContext = new AudioContext();

        oscillator = audioContext.createOscillator();

        gainNode = audioContext.createGain();

        // Soft piano-like electronic tone
        oscillator.type = "sine";

        // Start with zero volume
        gainNode.gain.value = 0;

        oscillator.connect(gainNode);

        gainNode.connect(audioContext.destination);

        oscillator.start();

        audioInitialized = true;
    }

    if (audioContext.state === "suspended") {
        await audioContext.resume();
    }
}


// ======================================================
// 4. PLAY NOTE SMOOTHLY
// ======================================================

async function playNote(frequency) {

    await initializeAudio();

    if (!frequency || frequency <= 0) {
        return;
    }

    const now = audioContext.currentTime;

    // Cancel any pending stop from the previous note
    voiceId++;

    // Smoothly change the frequency
    oscillator.frequency.cancelScheduledValues(now);

    oscillator.frequency.setTargetAtTime(
        frequency,
        now,
        0.035
    );

    // Smoothly increase volume
    gainNode.gain.cancelScheduledValues(now);

    gainNode.gain.setTargetAtTime(
        0.12,
        now,
        0.025
    );

    currentFrequency = frequency;
}


// ======================================================
// 5. STOP NOTE SMOOTHLY
// ======================================================

function stopNote() {

    if (!audioInitialized || !audioContext) {
        return;
    }

    const now = audioContext.currentTime;

    const currentVoiceId = ++voiceId;

    // Gradually reduce volume instead of cutting sound
    gainNode.gain.cancelScheduledValues(now);

    gainNode.gain.setTargetAtTime(
        0,
        now,
        0.07
    );

    currentFrequency = null;

    // Do not stop the oscillator permanently.
    // It remains ready for the next note.
}


// ======================================================
// 6. KEYBOARD HIGHLIGHT
// ======================================================

function highlightPianoKey(selectedKey) {

    pianoKeys.forEach(key => {
        key.classList.remove("active");
    });

    if (selectedKey) {
        selectedKey.classList.add("active");
    }
}


// ======================================================
// 7. FIND PIANO KEY FROM FINGERTIP X POSITION
// ======================================================

function getPianoKeyFromX(normalizedX) {

    if (!keyboard || pianoKeys.length === 0) {
        return null;
    }

    const keyboardRect = keyboard.getBoundingClientRect();

    const keyboardWidth = keyboardRect.width;

    if (keyboardWidth <= 0) {
        return null;
    }

    // Convert normalized camera position to keyboard position
    const positionX = normalizedX * keyboardWidth;

    // Ignore positions outside the keyboard
    if (positionX < 0 || positionX > keyboardWidth) {
        return null;
    }

    for (const key of pianoKeys) {

        const keyRect = key.getBoundingClientRect();

        const keyStart = keyRect.left - keyboardRect.left;

        const keyEnd = keyRect.right - keyboardRect.left;

        if (
            positionX >= keyStart &&
            positionX < keyEnd
        ) {
            return key;
        }
    }

    return null;
}


// ======================================================
// 8. PLAY DETECTED KEY
// ======================================================

let lastDetectedKey = null;

function playDetectedKey(key) {

    if (!key) {

        if (lastDetectedKey !== null) {

            stopNote();

            highlightPianoKey(null);

            lastDetectedKey = null;

            if (message) {
                message.textContent = "Move your finger over a piano key";
            }
        }

        return;
    }

    // Do not retrigger the same note repeatedly
    if (key === lastDetectedKey) {
        return;
    }

    lastDetectedKey = key;

    const note = key.dataset.note;

    const frequency = Number(key.dataset.frequency);

    if (!frequency) {
        return;
    }

    if (currentNote) {
        currentNote.textContent = note;
    }

    if (frequencyDisplay) {
        frequencyDisplay.textContent = `${frequency} Hz`;
    }

    if (message) {
        message.textContent = `Playing ${note}`;
    }

    highlightPianoKey(key);

    playNote(frequency);
}


// ======================================================
// 9. MANUAL KEYBOARD INTERACTION
// ======================================================

pianoKeys.forEach(key => {

    key.addEventListener("pointerdown", async event => {

        event.preventDefault();

        const frequency = Number(key.dataset.frequency);

        const note = key.dataset.note;

        if (!frequency) {
            return;
        }

        lastDetectedKey = key;

        highlightPianoKey(key);

        if (currentNote) {
            currentNote.textContent = note;
        }

        if (frequencyDisplay) {
            frequencyDisplay.textContent = `${frequency} Hz`;
        }

        if (message) {
            message.textContent = `Playing ${note}`;
        }

        await playNote(frequency);
    });

    key.addEventListener("pointerup", () => {

        stopNote();

        highlightPianoKey(null);

        lastDetectedKey = null;
    });

    key.addEventListener("pointerleave", () => {

        stopNote();

        highlightPianoKey(null);

        lastDetectedKey = null;
    });
});


// ======================================================
// 10. RESET BUTTON
// ======================================================

const resetButton =
    document.querySelector("#resetButton") ||
    document.querySelector("#resetBtn");

if (resetButton) {

    resetButton.addEventListener("click", () => {

        stopNote();

        highlightPianoKey(null);

        lastDetectedKey = null;

        if (currentNote) {
            currentNote.textContent = "--";
        }

        if (frequencyDisplay) {
            frequencyDisplay.textContent = "-- Hz";
        }

        if (message) {
            message.textContent = "Ready to play";
        }
    });
}


// ======================================================
// 11. MEDIAPIPE VARIABLES
// ======================================================

let cameraStream = null;

let handLandmarker = null;

let animationFrameId = null;

let lastVideoTime = -1;

let cameraRunning = false;


// ======================================================
// 12. HAND TRACKING SMOOTHING VARIABLES
// ======================================================

// Smoothed fingertip position
let smoothedX = null;
let smoothedY = null;

// Current stable key
let stableKey = null;

// Candidate key waiting to become stable
let candidateKey = null;
let candidateFrames = 0;

// Number of frames required before changing notes
const REQUIRED_STABLE_FRAMES = 3;

// Smoothing factor
const SMOOTHING_FACTOR = 0.25;

// Key switching tolerance
const KEY_HYSTERESIS = 0.025;


// ======================================================
// 13. INITIALIZE MEDIAPIPE
// ======================================================

async function initializeHandLandmarker() {

    if (handLandmarker) {
        return;
    }

    if (cameraStatus) {
        cameraStatus.textContent = "Loading hand tracking...";
    }

    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );

    handLandmarker = await HandLandmarker.createFromOptions(
        vision,
        {
            baseOptions: {
                modelAssetPath:
                    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",

                delegate: "GPU"
            },

            runningMode: "VIDEO",

            numHands: 1,

            minHandDetectionConfidence: 0.6,

            minHandPresenceConfidence: 0.6,

            minTrackingConfidence: 0.6
        }
    );

    if (cameraStatus) {
        cameraStatus.textContent = "Hand tracking ready";
    }
}


// ======================================================
// 14. DRAW HAND LANDMARKS
// ======================================================

function drawHandLandmarks(landmarks) {

    if (!handCanvas || !handContext) {
        return;
    }

    const width = handCanvas.width;
    const height = handCanvas.height;

    handContext.clearRect(
        0,
        0,
        width,
        height
    );

    if (!landmarks) {
        return;
    }

    // Hand connections
    const connections = [
        [0, 1], [1, 2], [2, 3], [3, 4],

        [0, 5], [5, 6], [6, 7], [7, 8],

        [5, 9], [9, 10], [10, 11], [11, 12],

        [9, 13], [13, 14], [14, 15], [15, 16],

        [13, 17], [17, 18], [18, 19], [19, 20],

        [0, 17]
    ];

    // Draw connections
    handContext.lineWidth = 3;

    handContext.strokeStyle = "#00f5ff";

    connections.forEach(connection => {

        const start = landmarks[connection[0]];

        const end = landmarks[connection[1]];

        handContext.beginPath();

        handContext.moveTo(
            start.x * width,
            start.y * height
        );

        handContext.lineTo(
            end.x * width,
            end.y * height
        );

        handContext.stroke();
    });

    // Draw landmarks
    landmarks.forEach((point, index) => {

        handContext.beginPath();

        handContext.arc(
            point.x * width,
            point.y * height,
            index === 8 ? 8 : 4,
            0,
            Math.PI * 2
        );

        handContext.fillStyle =
            index === 8 ? "#ff4fd8" : "#ffffff";

        handContext.fill();
    });
}


// ======================================================
// 15. SMOOTH FINGERTIP POSITION
// ======================================================

function smoothPosition(x, y) {

    if (smoothedX === null || smoothedY === null) {

        smoothedX = x;

        smoothedY = y;

        return {
            x: smoothedX,
            y: smoothedY
        };
    }

    smoothedX +=
        (x - smoothedX) * SMOOTHING_FACTOR;

    smoothedY +=
        (y - smoothedY) * SMOOTHING_FACTOR;

    return {
        x: smoothedX,
        y: smoothedY
    };
}


// ======================================================
// 16. STABLE KEY DETECTION
// ======================================================

function getStableKey(detectedKey, normalizedX) {

    // Keep the current key while the finger is close
    // to its boundary. This prevents rapid switching.

    if (stableKey && detectedKey !== stableKey) {

        const keyboardRect = keyboard.getBoundingClientRect();

        const stableRect = stableKey.getBoundingClientRect();

        const stableStart =
            (stableRect.left - keyboardRect.left) /
            keyboardRect.width;

        const stableEnd =
            (stableRect.right - keyboardRect.left) /
            keyboardRect.width;

        const insideWithTolerance =
            normalizedX >= stableStart - KEY_HYSTERESIS &&
            normalizedX <= stableEnd + KEY_HYSTERESIS;

        if (insideWithTolerance) {
            return stableKey;
        }
    }

    // No key detected
    if (!detectedKey) {

        candidateKey = null;

        candidateFrames = 0;

        return stableKey;
    }

    // Same candidate key
    if (detectedKey === candidateKey) {

        candidateFrames++;

    } else {

        candidateKey = detectedKey;

        candidateFrames = 1;
    }

    // Wait until the new key is stable
    if (candidateFrames >= REQUIRED_STABLE_FRAMES) {

        stableKey = detectedKey;

        candidateKey = null;

        candidateFrames = 0;
    }

    return stableKey;
}


// ======================================================
// 17. TRACK HAND
// ======================================================

function trackHand() {

    if (!cameraRunning || !handLandmarker) {
        return;
    }

    if (
        cameraVideo.readyState >= 2 &&
        cameraVideo.currentTime !== lastVideoTime
    ) {

        lastVideoTime = cameraVideo.currentTime;

        const results = handLandmarker.detectForVideo(
            cameraVideo,
            performance.now()
        );

        if (
            results.landmarks &&
            results.landmarks.length > 0
        ) {

            const landmarks = results.landmarks[0];

            // Index fingertip is landmark 8
            const fingertip = landmarks[8];

            // Mirror correction
            const rawX = 1 - fingertip.x;

            const rawY = fingertip.y;

            // Smooth position
            const position = smoothPosition(
                rawX,
                rawY
            );

            const normalizedX = position.x;

            const normalizedY = position.y;

            // Draw hand
            drawHandLandmarks(landmarks);

            // Find key
            const detectedKey = getPianoKeyFromX(
                normalizedX
            );

            // Make key detection stable
            const finalKey = getStableKey(
                detectedKey,
                normalizedX
            );

            // Play note
            playDetectedKey(finalKey);

            if (trackingHud) {

                trackingHud.textContent =
                    `X: ${normalizedX.toFixed(2)} | ` +
                    `Y: ${normalizedY.toFixed(2)}`;
            }

            if (cameraMessage) {
                cameraMessage.textContent =
                    "Hand detected — move your index finger";
            }

        } else {

            // No hand detected
            drawHandLandmarks(null);

            // Reset tracking values
            smoothedX = null;
            smoothedY = null;

            stableKey = null;
            candidateKey = null;
            candidateFrames = 0;

            playDetectedKey(null);

            if (trackingHud) {
                trackingHud.textContent = "No hand detected";
            }

            if (cameraMessage) {
                cameraMessage.textContent =
                    "Show your hand to the camera";
            }
        }
    }

    animationFrameId = requestAnimationFrame(trackHand);
}


// ======================================================
// 18. START CAMERA
// ======================================================

async function startCamera() {
    try {
        if (cameraRunning) return;

        if (cameraStatus) {
            cameraStatus.textContent = "Starting camera...";
        }

        // Open camera first
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                facingMode: "user"
            },
            audio: false
        });

        cameraVideo.srcObject = cameraStream;

        await cameraVideo.play();

        handCanvas.width = cameraVideo.videoWidth;
        handCanvas.height = cameraVideo.videoHeight;

        cameraRunning = true;

        if (cameraStatus) {
            cameraStatus.textContent = "Camera active";
        }

        if (cameraMessage) {
            cameraMessage.textContent =
                "Loading hand tracking...";
        }

        // Load hand tracking after camera starts
        await initializeHandLandmarker();

        if (cameraMessage) {
            cameraMessage.textContent =
                "Show your hand to the camera";
        }

        trackHand();

    } catch (error) {
        console.error("Camera error:", error);

        if (cameraStatus) {
            cameraStatus.textContent = "Camera error";
        }

        if (cameraMessage) {
            cameraMessage.textContent = error.message;
        }
    }
}


// ======================================================
// 19. STOP CAMERA
// ======================================================

function stopCamera() {

    cameraRunning = false;

    if (animationFrameId) {

        cancelAnimationFrame(animationFrameId);

        animationFrameId = null;
    }

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;
    }

    if (cameraVideo) {
        cameraVideo.srcObject = null;
    }

    drawHandLandmarks(null);

    // Reset hand tracking
    smoothedX = null;
    smoothedY = null;

    stableKey = null;
    candidateKey = null;
    candidateFrames = 0;

    lastDetectedKey = null;

    stopNote();

    highlightPianoKey(null);

    if (cameraStatus) {
        cameraStatus.textContent = "Camera stopped";
    }

    if (cameraMessage) {
        cameraMessage.textContent =
            "Camera is turned off";
    }

    if (trackingHud) {
        trackingHud.textContent = "--";
    }
}


// ======================================================
// 20. CAMERA BUTTONS
// ======================================================

if (startCameraButton) {

    startCameraButton.addEventListener(
        "click",
        startCamera
    );
}

if (stopCameraButton) {
    stopCameraButton.addEventListener("click", stopCamera);
}


// ======================================================
// 21. INITIAL MESSAGE
// ======================================================

if (message) {
    message.textContent = "Ready to play";
}

console.log("Air Piano JavaScript loaded successfully");