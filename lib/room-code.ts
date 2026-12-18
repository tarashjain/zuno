import { randomInt } from 'node:crypto'

// Shareable room codes are strictly 6 numeric digits so they're fast to type on mobile keypads and read aloud.
const CODE_LENGTH = 6

export function generateRoomCode(): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += String(randomInt(0, 10))
  }
  return code
}
