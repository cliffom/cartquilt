"""Run with PyBoy: python tests/gbdk/towpath.py path/to/towpath.gbc"""

import sys

from pyboy import PyBoy


def player_position(game):
    # Sprite 0's OAM coordinates include the hardware offset and exclude camera scroll.
    x = game.memory[0xFE01] - 8 + game.memory[0xFF43]
    y = game.memory[0xFE00] - 16 + game.memory[0xFF42]
    return x, y


def verify_scroll_to_wall(game):
    # Towpath starts this leg at (16, 64). The top row of the player tile
    # has its first opaque pixel three pixels from the sprite's left edge.
    y = 64
    previous = 16
    color = game.screen.image.getpixel((previous + 3, y))
    game.button_press("right")
    for _ in range(220):
        game.tick(1)
        row = game.screen.image.load()
        left = next(x for x in range(160) if row[x, y] == color) - 3
        world_x = left + game.screen.tilemap_position_list[y][0]
        if 16 < previous < 192:
            assert world_x == previous + 1, ("scrolling frame", previous, world_x)
        previous = world_x
    game.button_release("right")
    game.tick(2)
    assert previous == 192 and player_position(game) == (192, 64)


def move(game, buttons, ticks, expected):
    for button in buttons:
        game.button_press(button)
    game.tick(ticks, False)
    for button in buttons:
        game.button_release(button)
    game.tick(2)
    actual = player_position(game)
    assert actual == expected, (buttons, ticks, actual, expected)


def verify_towpath(rom):
    game = PyBoy(rom, window="null", sound_emulated=False)
    try:
        game.set_emulation_speed(0)
        game.tick(200, False)
        assert player_position(game) == (16, 64), "Expected Towpath's west quay spawn"
        move(game, ("up", "right"), 16, (32, 64))
        move(game, ("down", "left"), 16, (16, 64))
        move(game, ("left", "right", "down"), 8, (16, 72))
        move(game, ("up",), 8, (16, 64))
        verify_scroll_to_wall(game)
        move(game, ("down",), 8, (192, 72))
        move(game, ("right",), 100, (248, 72))
        move(game, ("down",), 100, (248, 112))
        move(game, ("left",), 100, (148, 112))
        move(game, ("down",), 100, (148, 168))
    finally:
        game.stop(save=False)


if __name__ == "__main__":
    verify_towpath(sys.argv[1])
