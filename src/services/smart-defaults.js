/**
 * Smart defaults: which scene the app opens on, and which five scenes the quick
 * pick bar offers, both as a function of the hour.
 *
 * Each row is [startHour, endHour, defaultSceneId, quickSceneIds].
 */
const TABLE = [
  [6, 9, 'subway', ['subway', 'driving', 'meeting', 'cooking', 'running']],
  [9, 12, 'meeting', ['meeting', 'overtime', 'cafe', 'hospital', 'bank']],
  [12, 14, 'restaurant', ['restaurant', 'cafe', 'meeting', 'supermarket', 'haircut']],
  [14, 18, 'meeting', ['meeting', 'overtime', 'cafe', 'hospital', 'mall']],
  [18, 20, 'gym', ['gym', 'running', 'restaurant', 'supermarket', 'driving']],
  [20, 22, 'restaurant', ['restaurant', 'home-office', 'cinema', 'overtime', 'driving']],
  [22, 6, 'overtime', ['overtime', 'home-office', 'driving', 'hotel', 'airport']],
]

function rowFor(hour) {
  for (const row of TABLE) {
    const [start, end] = row
    const inRow = start > end ? hour >= start || hour < end : hour >= start && hour < end
    if (inRow) return row
  }
  return TABLE[1]
}

/** Scene id the app should open on at `hour` (defaults to now). */
export function quickPickSceneId(hour = new Date().getHours()) {
  return rowFor(hour)[2]
}

/** Five scene ids for the quick pick bar at `hour` (defaults to now). */
export function quickSceneIds(hour = new Date().getHours()) {
  return rowFor(hour)[3]
}
