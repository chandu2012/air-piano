from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, RedirectResponse

from key_detection import detect_key
from fastapi import FastAPI


app = FastAPI()

app.mount(
    "/static",
    StaticFiles(directory="static"),
    name="static"
)


@app.get("/")
def home():
    return RedirectResponse(url="/static/index.html")

piano_keys = [
    {
        "key": "C4",
        "note": "C",
        "frequency": 261.63
    },
    {
        "key": "D4",
        "note": "D",
        "frequency": 293.66
    },
    {
        "key": "E4",
        "note": "E",
        "frequency": 329.63
    },
    {
        "key": "F4",
        "note": "F",
        "frequency": 349.23
    },
    {
        "key": "G4",
        "note": "G",
        "frequency": 392.00
    },
    {
        "key": "A4",
        "note": "A",
        "frequency": 440.00
    },
    {
        "key": "B4",
        "note": "B",
        "frequency": 493.88
    }
]
@app.get("/piano-keys")
def get_piano_keys():
    return piano_keys

@app.get("/detect-key")
def detect_piano_key(x: int):
    key = detect_key(x)

    return {
        "x_coordinate": x,
        "detected_key": key
    }