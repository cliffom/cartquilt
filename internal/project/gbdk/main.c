#include <gb/gb.h>
#include <gb/cgb.h>
#include <stdint.h>
#include "scene.h"

#define TILE_SIZE 8
#define SCREEN_WIDTH 160
#define SCREEN_HEIGHT 144
#define MAP_PX_WIDTH (MAP_WIDTH * TILE_SIZE)
#define MAP_PX_HEIGHT (MAP_HEIGHT * TILE_SIZE)

static const uint8_t background_tiles[] = {
    0x00,0x00, 0x00,0x00, 0x22,0x00, 0x00,0x00, 0x00,0x00, 0x08,0x00, 0x00,0x00, 0x00,0x00,
    0xff,0xff, 0xff,0x80, 0xff,0x80, 0xff,0xff, 0xff,0x08, 0xff,0x08, 0xff,0x08, 0xff,0xff,
    0x00,0x00, 0x00,0x00, 0x40,0x00, 0x00,0x00, 0x00,0x00, 0x04,0x00, 0x00,0x00, 0x00,0x00,
    0x77,0xff, 0xee,0xff, 0x00,0xff, 0x00,0xff, 0xdd,0xff, 0xbb,0xff, 0x00,0xff, 0x00,0xff,
};
static const uint8_t player_tile[] = {
    0x00,0x18, 0x18,0x24, 0x24,0x5a, 0x24,0x5a, 0x7e,0x42, 0x3c,0x3c, 0x24,0x24, 0x00,0x00,
};
static const palette_color_t background_palette[] = {
    RGB(24, 28, 17), RGB(16, 23, 13), RGB(6, 13, 20), RGB(2, 7, 10),
};
static const palette_color_t player_palette[] = {
    RGB(0, 0, 0), RGB(31, 28, 11), RGB(7, 4, 12), RGB(28, 16, 3),
};

static uint8_t is_open(int16_t x, int16_t y) {
    if (x < 0 || y < 0 || x + TILE_SIZE > MAP_PX_WIDTH || y + TILE_SIZE > MAP_PX_HEIGHT) {
        return 0;
    }

    const uint8_t left = (uint16_t)x / TILE_SIZE;
    const uint8_t right = ((uint16_t)x + TILE_SIZE - 1) / TILE_SIZE;
    const uint16_t top = ((uint16_t)y / TILE_SIZE) * MAP_WIDTH;
    const uint16_t bottom = (((uint16_t)y + TILE_SIZE - 1) / TILE_SIZE) * MAP_WIDTH;
    return !(collision[top + left] || collision[top + right] ||
             collision[bottom + left] || collision[bottom + right]);
}

static uint8_t camera_position(int16_t player, int16_t map_size, int16_t screen_size) {
    const int16_t centered = player - (screen_size - TILE_SIZE) / 2;
    const int16_t limit = map_size - screen_size;
    if (centered <= 0 || limit <= 0) return 0;
    return centered < limit ? centered : limit;
}

static void render(int16_t x, int16_t y) {
    const uint8_t camera_x = camera_position(x, MAP_PX_WIDTH, SCREEN_WIDTH);
    const uint8_t camera_y = camera_position(y, MAP_PX_HEIGHT, SCREEN_HEIGHT);
    move_sprite(0, x - camera_x + 8, y - camera_y + 16);
    // VBlank copies the staged sprite to OAM. Apply its matching scroll before scanout.
    vsync();
    move_bkg(camera_x, camera_y);
}

void main(void) {
    int16_t x = SPAWN_X;
    int16_t y = SPAWN_Y;
    DISPLAY_OFF;
    VBK_REG = 0;
    set_bkg_data(0, 4, background_tiles);
    // Tiles outside a small room share the visible wall tile.
    fill_bkg_rect(0, 0, 32, 32, 1);
    set_bkg_tiles(0, 0, MAP_WIDTH, MAP_HEIGHT, tilemap);
    VBK_REG = 1;
    fill_bkg_rect(0, 0, 32, 32, 0);
    VBK_REG = 0;
    set_bkg_palette(0, 1, background_palette);
    set_sprite_palette(0, 1, player_palette);
    SPRITES_8x8;
    set_sprite_data(0, 1, player_tile);
    set_sprite_tile(0, 0);
    set_sprite_prop(0, 0);
    render(x, y);
    SHOW_BKG;
    SHOW_SPRITES;
    DISPLAY_ON;

    while (1) {
        const uint8_t buttons = joypad();
        int16_t next_x = x;
        int16_t next_y = y;
        // The browser D-pad cancels opposing buttons and breaks diagonal ties horizontally.
        const int8_t dx = !!(buttons & J_RIGHT) - !!(buttons & J_LEFT);
        const int8_t dy = !!(buttons & J_DOWN) - !!(buttons & J_UP);
        if (dx) next_x += dx;
        else next_y += dy;
        if ((next_x != x || next_y != y) && is_open(next_x, next_y)) {
            x = next_x;
            y = next_y;
        }
        render(x, y);
    }
}
