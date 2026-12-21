// Players have no accounts, only keys. A key gives a name and a colour that stay the same for everyone.

const START = ['mo', 'ki', 'ra', 'lu', 'be', 'to', 'na', 'fi', 'du', 'ze', 'pa', 'ho', 'mi', 'vo', 'sa', 'je']
const END = ['ra', 'bo', 'lin', 'ko', 'mi', 'ster', 'na', 'to', 'vi', 'dle', 'sha', 'rik', 'nny', 'lo', 'zo', 'pp']
const COLOURS = ['#e4572e', '#2e86ab', '#f2a541', '#7a9e3f', '#c05299', '#3d5a80', '#d8a48f', '#5f9ea0', '#b56576', '#8d6b94', '#4f9d69', '#e07a5f']

const byte = (key: string, i: number) => parseInt(key.slice(i * 2, i * 2 + 2), 16) || 0

export const nameOf = (key: string) => (START[byte(key, 3) % 16] ?? '') + (END[byte(key, 7) % 16] ?? '') + (byte(key, 11) % 90 + 10)
export const colourOf = (key: string) => COLOURS[byte(key, 5) % COLOURS.length] ?? '#e4572e'
