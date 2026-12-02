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
const pauseMusicButton = document.querySelector("#pauseMusic");

let musicPaused = false;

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
// 7. FIND PIANO KEY FROM FINGERTIP POSITION
// ======================================================

function getPianoKeyFromPosition(normalizedX, normalizedY) {

    if (!keyboard || pianoKeys.length === 0 || !cameraVideo) {
        return null;
    }

    const preview = cameraVideo.parentElement;
    const previewRect = preview.getBoundingClientRect();

    const videoWidth = cameraVideo.videoWidth;
    const videoHeight = cameraVideo.videoHeight;

    if (
        !videoWidth ||
        !videoHeight ||
        !previewRect.width ||
        !previewRect.height
    ) {
        return null;
    }

    // Match the video element's object-fit: cover positioning.
    const scale = Math.max(
        previewRect.width / videoWidth,
        previewRect.height / videoHeight
    );

    const renderedWidth = videoWidth * scale;
    const renderedHeight = videoHeight * scale;

    const offsetX = (previewRect.width - renderedWidth) / 2;
    const offsetY = (previewRect.height - renderedHeight) / 2;

    const pointX =
        previewRect.left +
        offsetX +
        normalizedX * renderedWidth;

    const pointY =
        previewRect.top +
        offsetY +
        normalizedY * renderedHeight;

    const keyboardRect = keyboard.getBoundingClientRect();

    // Finger must be within the keyboard's actual area.
    if (
        pointX < keyboardRect.left ||
        pointX > keyboardRect.right ||
        pointY < keyboardRect.top ||
        pointY > keyboardRect.bottom
    ) {
        return null;
    }

    // Black keys overlap white keys, so test them first.
    const blackKeys = pianoKeys.filter(key =>
        key.classList.contains("black-key")
    );

    for (const key of blackKeys) {

        const rect = key.getBoundingClientRect();

        if (
            pointX >= rect.left &&
            pointX <= rect.right &&
            pointY >= rect.top &&
            pointY <= rect.bottom
        ) {
            return key;
        }
    }

    // Then test the white keys.
    for (const key of pianoKeys) {

        if (key.classList.contains("black-key")) {
            continue;
        }

        const rect = key.getBoundingClientRect();

        if (
            pointX >= rect.left &&
            pointX <= rect.right &&
            pointY >= rect.top &&
            pointY <= rect.bottom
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

    if (musicPaused) {
        key = null;
    }

    if (!key) {

        if (lastDetectedKey !== null) {

            stopNote();

            highlightPianoKey(null);

            lastDetectedKey = null;

            if (message) {
                message.textContent =
                    "Move your finger over a piano key";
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

        if (musicPaused) {
            return;
        }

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
// FINGER AUDIO VOICES
// ======================================================

const fingerVoices = new Map();

async function playFingerTone(fingerName, frequency) {

    await initializeAudio();

    let voice = fingerVoices.get(fingerName);

    // Create a voice for this finger
    if (!voice) {

        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.type = "sine";
        oscillator.frequency.value = frequency;

        gain.gain.value = 0;

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start();

        voice = {
            oscillator: oscillator,
            gain: gain
        };

        fingerVoices.set(fingerName, voice);
    }

    const now = audioContext.currentTime;

    voice.oscillator.frequency.setTargetAtTime(
        frequency,
        now,
        0.03
    );

    voice.gain.gain.setTargetAtTime(
        0.12,
        now,
        0.03
    );
}


function stopFingerTone(fingerName) {

    const voice = fingerVoices.get(fingerName);

    if (!voice || !audioContext) {
        return;
    }

    const now = audioContext.currentTime;

    voice.gain.gain.setTargetAtTime(
        0,
        now,
        0.04
    );

    voice.oscillator.stop(now + 0.2);

    fingerVoices.delete(fingerName);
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

function getStableKey(detectedKey) {

    // Leaving the keyboard immediately releases the note.
    if (!detectedKey) {

        stableKey = null;

        candidateKey = null;

        candidateFrames = 0;

        return null;
    }

    if (detectedKey === candidateKey) {

        candidateFrames++;

    } else {

        candidateKey = detectedKey;

        candidateFrames = 1;
    }

    if (candidateFrames >= REQUIRED_STABLE_FRAMES) {

        stableKey = detectedKey;

        candidateKey = null;

        candidateFrames = 0;
    }

    return stableKey;
}

// ======================================================
// FINGER FOLD DETECTION
// ======================================================

function distanceBetween(point1, point2) {
    return Math.hypot(
        point1.x - point2.x,
        point1.y - point2.y
    );
}

function isFingerFolded(landmarks, finger) {

    // Thumb
    if (finger.name === "Thumb") {

        const tip = landmarks[4];
        const joint = landmarks[3];
        const palm = landmarks[5];

        return (
            distanceBetween(tip, palm) <
            distanceBetween(joint, palm)
        );
    }

    // Index, middle, ring and pinky
    const tip = landmarks[finger.tip];
    const pip = landmarks[finger.pip];
    const base = landmarks[finger.base];

    const tipDistance = distanceBetween(tip, base);
    const pipDistance = distanceBetween(pip, base);

    return tipDistance < pipDistance * 1.15;
}
// Find a piano key using the fingertip's camera position
function getPianoKeyFromCameraX(normalizedX) {

    if (!keyboard || !cameraVideo) {
        return null;
    }

    const videoRect = cameraVideo.getBoundingClientRect();
    const keyboardRect = keyboard.getBoundingClientRect();

    // Convert camera position to screen position
    const fingerX =
        videoRect.left + normalizedX * videoRect.width;

    // Ignore fingers outside the keyboard
    if (
        fingerX < keyboardRect.left ||
        fingerX > keyboardRect.right
    ) {
        return null;
    }

    // Check black keys first because they overlap white keys
    const orderedKeys = [...pianoKeys].sort((a, b) => {
        return Number(b.classList.contains("black-key")) -
               Number(a.classList.contains("black-key"));
    });

    for (const key of orderedKeys) {

        const keyRect = key.getBoundingClientRect();

        if (
            fingerX >= keyRect.left &&
            fingerX < keyRect.right
        ) {
            return key;
        }
    }

    return null;
}

// ======================================================
// 17. TRACK ALL FIVE FINGERS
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

            // Track only the first hand
            const landmarks = results.landmarks[0];

            // Five fingers
            const fingers = [
                {
                    name: "Thumb",
                    tip: 4,
                    pip: 3,
                    base: 2
                },
                {
                    name: "Index",
                    tip: 8,
                    pip: 6,
                    base: 5
                },
                {
                    name: "Middle",
                    tip: 12,
                    pip: 10,
                    base: 9
                },
                {
                    name: "Ring",
                    tip: 16,
                    pip: 14,
                    base: 13
                },
                {
                    name: "Pinky",
                    tip: 20,
                    pip: 18,
                    base: 17
                }
            ];

            const foldedFingers = [];

            const activeKeys = [];

            // Draw the hand
            drawHandLandmarks(landmarks);

            // Check every finger
            fingers.forEach(finger => {

                const folded = isFingerFolded(
                    landmarks,
                    finger
                );

                if (folded) {

                    foldedFingers.push(finger.name);

    
                    if (musicPaused) {
                         stopFingerTone(finger.name);
                         return;
                    }
                    // Fingertip position
                    const fingertip = landmarks[finger.tip];
                    // Mirror correction
                    const normalizedX = 1 - fingertip.x;

                    // Find the piano key under this finger
                    const key = getPianoKeyFromCameraX(
                        normalizedX
                    );

                    if (key) {

                        const frequency = Number(
                            key.dataset.frequency
                        );

                        // Play only while folded
                        playFingerTone(
                            finger.name,
                            frequency
                        );

                        activeKeys.push(key);

                    } else {

                        // Finger folded outside keyboard
                        stopFingerTone(finger.name);
                    }

                } else {

                    // Finger unfolded: stop its sound
                    stopFingerTone(finger.name);
                }
            });

            // Highlight keys currently being played
            pianoKeys.forEach(key => {
                key.classList.remove("active");
            });

            activeKeys.forEach(key => {
                key.classList.add("active");
            });

            if (trackingHud) {

                trackingHud.textContent =
                    foldedFingers.length > 0
                        ? "FOLDED: " + foldedFingers.join(", ")
                        : "FOLD A FINGER TO PLAY";
            }

            if (cameraMessage) {

                cameraMessage.textContent =
                    foldedFingers.length > 0
                        ? "Playing with folded fingers"
                        : "Fold any finger to play a note";
            }

        } else {

            // No hand detected
            drawHandLandmarks(null);

            // Stop all finger sounds
            fingersStopAll();

            if (trackingHud) {
                trackingHud.textContent = "No hand detected";
            }

            if (cameraMessage) {
                cameraMessage.textContent =
                    "Show one hand to the camera";
            }
        }
    }

    animationFrameId = requestAnimationFrame(trackHand);
}


// Stop every finger voice
function fingersStopAll() {

    fingerVoices.forEach((voice, fingerName) => {
        stopFingerTone(fingerName);
    });

    pianoKeys.forEach(key => {
        key.classList.remove("active");
    });
}

// ======================================================
// 18. START CAMERA
// ======================================================

async function startCamera() {

    try {

        if (cameraRunning) {
            return;
        }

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

    musicPaused = false;

    if (pauseMusicButton) {
        pauseMusicButton.textContent = "Pause Music";
    }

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

if (pauseMusicButton) {

    pauseMusicButton.addEventListener("click", () => {

        musicPaused = !musicPaused;

        pauseMusicButton.textContent =
            musicPaused ? "Resume Music" : "Pause Music";

        if (musicPaused) {

            stableKey = null;
            candidateKey = null;
            candidateFrames = 0;

            fingersStopAll();

            stopNote();

            highlightPianoKey(null);

            lastDetectedKey = null;

            if (message) {
                message.textContent = "Music paused";
            }

        } else if (message) {

            message.textContent =
                "Music resumed — move your finger over a key";
        }
    });
}

if (stopCameraButton) {

    stopCameraButton.addEventListener(
        "click",
        stopCamera
    );
}


// ======================================================
// 21. INITIAL MESSAGE
// ======================================================

if (message) {
    message.textContent = "Ready to play";
}

console.log("Air Piano JavaScript loaded successfully");

// How to Play Popup
const howToPlayButton = document.getElementById("howToPlay");
const howToPlayModal = document.getElementById("howToPlayModal");
const closeHowToPlayButton = document.getElementById("closeHowToPlay");

howToPlayButton.addEventListener("click", () => {
    howToPlayModal.classList.remove("hidden");
});

closeHowToPlayButton.addEventListener("click", () => {
    howToPlayModal.classList.add("hidden");
});

// Close popup when clicking outside
howToPlayModal.addEventListener("click", (event) => {
    if (event.target === howToPlayModal) {
        howToPlayModal.classList.add("hidden");
    }
});
