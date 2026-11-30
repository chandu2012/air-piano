def detect_key(x):
    keyboard_start = 100
    keyboard_end = 800
    key_width = 100

    keys = ["C", "D", "E", "F", "G", "A", "B"]

    if x < keyboard_start or x >= keyboard_end:
        return "No key"

    key_index = (x - keyboard_start) // key_width

    return keys[key_index]
