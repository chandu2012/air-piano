const pianoKeys = document.querySelectorAll(".piano-key");

const currentNote = document.getElementById("currentNote");
const frequencyDisplay = document.getElementById("frequency");
const message = document.getElementById("message");

const soundBars = document.getElementById("soundBars");
const resetButton = document.getElementById("resetButton");

const keyboard = document.getElementById("keyboard");

let audioContext = null;
let oscillator = null;
let gainNode = null;


/* Create audio */

function createAudio() {

    if (!audioContext) {

        audioContext = new AudioContext();

        gainNode = audioContext.createGain();

        gainNode.gain.value = 0;

        gainNode.connect(audioContext.destination);
    }

}


/* Play a piano note */

async function playNote(frequency) {

    createAudio();

    if (audioContext.state === "suspended") {
        await audioContext.resume();
    }

    oscillator = audioContext.createOscillator();

    oscillator.type = "triangle";

    oscillator.frequency.value = frequency;

    oscillator.connect(gainNode);

    oscillator.start();

    gainNode.gain.cancelScheduledValues(audioContext.currentTime);

    gainNode.gain.setTargetAtTime(
        0.2,
        audioContext.currentTime,
        0.03
    );

    soundBars.classList.add("active");
}


/* Stop the sound */

function stopNote() {

    if (!audioContext || !gainNode || !oscillator) {
        return;
    }

    gainNode.gain.cancelScheduledValues(audioContext.currentTime);

    gainNode.gain.setTargetAtTime(
        0,
        audioContext.currentTime,
        0.08
    );

    oscillator.stop(audioContext.currentTime + 0.3);

    oscillator = null;

    soundBars.classList.remove("active");
}


/* Send coordinate to FastAPI */

async function detectKey(x) {

    try {

        const response = await fetch(
            `/detect-key?x=${x}`
        );

        const data = await response.json();

        currentNote.textContent = data.detected_key;

        if (data.detected_key === "No key") {

            frequencyDisplay.textContent = "No key detected";

        } else {

            frequencyDisplay.textContent = "Note detected";

        }

        message.textContent =
            `Detected note: ${data.detected_key}`;

    } catch (error) {

        message.textContent =
            "Could not connect to the backend";

        console.error(error);

    }

}


/* Handle piano key interaction */

pianoKeys.forEach((key) => {

    key.addEventListener("pointerdown", async (event) => {

        event.preventDefault();

        const note = key.dataset.note;

        const frequency = Number(key.dataset.frequency);

        const rect = keyboard.getBoundingClientRect();

        const pointerX = event.clientX - rect.left;

        const percentage = pointerX / rect.width;

        const backendX = Math.min(
            799,
            Math.max(
                100,
                Math.floor(100 + percentage * 700)
            )
        );

        pianoKeys.forEach((item) => {
            item.classList.remove("active");
        });

        key.classList.add("active");

        currentNote.textContent = note;

        frequencyDisplay.textContent =
            `${frequency} Hz`;

        message.textContent =
            `Playing note ${note}`;

        await detectKey(backendX);

        playNote(frequency);

    });


    key.addEventListener("pointerup", () => {

        key.classList.remove("active");

        stopNote();

    });


    key.addEventListener("pointerleave", () => {

        key.classList.remove("active");

        stopNote();

    });

});


/* Reset the interface */

resetButton.addEventListener("click", () => {

    currentNote.textContent = "--";

    frequencyDisplay.textContent =
        "Waiting for input";

    message.textContent =
        "Your musical journey starts here";

    pianoKeys.forEach((key) => {
        key.classList.remove("active");
    });

    stopNote();

});