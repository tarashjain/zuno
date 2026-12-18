export function buildRoomShareMessage(gameName: string, code: string, roomUrl?: string): string {
  const cleanUrl = roomUrl?.trim()
  if (cleanUrl) {
    return `Join my ${gameName} room on Zuno! Room code: ${code}\n${cleanUrl}`
  }
  return `Join my ${gameName} room on Zuno! Room code: ${code}`
}
