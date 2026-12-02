"""Run with PyBoy: python tests/gbdk/towpath.py path/to/towpath.gbc"""

import sys

from pyboy import PyBoy


def player_position(game):
    # Sprite 0's OAM coordinates include the hardware offset and exclude camera scroll.
    x = game.memory[0xFE01] - 8 + game.memory[0xFF43]
    y = game.memory[0xFE00] - 16 + game.memory[0xFF42]
    return x, y


def verify_towpath(rom):
    checkpoints = [
        (("up", "right"), 16, (32, 64)),
        (("down", "left"), 16, (16, 64)),
        (("left", "right", "down"), 8, (16, 72)),
        (("up",), 8, (16, 64)),
        (("right",), 220, (192, 64)),
        (("down",), 8, (192, 72)),
        (("right",), 100, (248, 72)),
        (("down",), 100, (248, 112)),
        (("left",), 100, (148, 112)),
        (("down",), 100, (148, 168)),
    ]
    game = PyBoy(rom, window="null", sound_emulated=False)
    try:
        game.set_emulation_speed(0)
        game.tick(200, False)
        assert player_position(game) == (16, 64), "Expected Towpath's west quay spawn"
        for buttons, ticks, expected in checkpoints:
            for button in buttons:
                game.button_press(button)
            game.tick(ticks, False)
            for button in buttons:
                game.button_release(button)
            # Allow the final sprite position to reach hardware OAM during VBlank.
            game.tick(2, False)
            actual = player_position(game)
            assert actual == expected, (buttons, ticks, actual, expected)
    finally:
        game.stop(save=False)


if __name__ == "__main__":
    verify_towpath(sys.argv[1])
