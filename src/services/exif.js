/**
 * EXIF writing + the one save path used by the save FAB.
 *
 * Order of preference on save:
 *   1. Web Share API with a File — on mobile this offers "Save Image" into the
 *      camera roll, which is what users actually want.
 *   2. Plain download link (desktop, and any browser without file sharing).
 *   3. Manual overlay with the image + "long press → save" hint, for when we run
 *      inside a cross-origin iframe where downloads are silently blocked.
 */
import piexif from 'piexifjs'
import { brandForModel } from '../data/devices.js'
import { showManualSave } from './manual-save.js'

/** Guess make/model from the UA so the EXIF looks like it came from this phone. */
export function guessDevice() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return { make: 'Apple', model: 'iPhone 15 Pro' }
  if (/Huawei|HUAWEI/.test(ua)) return { make: 'HUAWEI', model: 'P60 Pro' }
  if (/Xiaomi|Redmi/.test(ua)) return { make: 'Xiaomi', model: 'Xiaomi 14' }
  if (/OPPO/.test(ua)) return { make: 'OPPO', model: 'Find X7 Ultra' }
  if (/vivo/.test(ua)) return { make: 'vivo', model: 'X100 Pro' }
  if (/Samsung/.test(ua)) return { make: 'Samsung', model: 'Galaxy S24 Ultra' }
  if (/Pixel/.test(ua)) return { make: 'Google', model: 'Pixel 8 Pro' }
  return { make: 'Apple', model: 'iPhone 15' }
}

const pad2 = (n) => String(n).padStart(2, '0')

/** EXIF-style local timestamp: 2026:11:30 09:41:00 */
export function formatExifDate(date) {
  return `${date.getFullYear()}:${pad2(date.getMonth() + 1)}:${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}

/** EXIF GPS datestamp: 2026:11:30 */
export function formatGpsDate(date) {
  return `${date.getFullYear()}:${pad2(date.getMonth() + 1)}:${pad2(date.getDate())}`
}

/** Download filename timestamp: 20261130_094100 */
export function formatFileTimestamp(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}_${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
}

/** Decimal degrees → EXIF rational triple [deg, min, sec*100]. */
export function decToDms(value) {
  const deg = Math.floor(value)
  const minutesFloat = (value - deg) * 60
  const min = Math.floor(minutesFloat)
  const sec = Math.round((minutesFloat - min) * 60 * 100)
  return [
    [deg, 1],
    [min, 1],
    [sec, 100],
  ]
}

/** GPS IFD for a {lat, lng, alt} point. */
export function buildGpsIfd(gps, date) {
  const ifd = {}
  ifd[piexif.GPSIFD.GPSLatitudeRef] = gps.lat >= 0 ? 'N' : 'S'
  ifd[piexif.GPSIFD.GPSLatitude] = decToDms(Math.abs(gps.lat))
  ifd[piexif.GPSIFD.GPSLongitudeRef] = gps.lng >= 0 ? 'E' : 'W'
  ifd[piexif.GPSIFD.GPSLongitude] = decToDms(Math.abs(gps.lng))
  if (gps.alt != null) {
    ifd[piexif.GPSIFD.GPSAltitudeRef] = gps.alt >= 0 ? 0 : 1
    ifd[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(gps.alt) * 100), 100]
  }
  ifd[piexif.GPSIFD.GPSDateStamp] = formatGpsDate(date)
  ifd[piexif.GPSIFD.GPSTimeStamp] = [
    [date.getUTCHours(), 1],
    [date.getUTCMinutes(), 1],
    [date.getUTCSeconds(), 1],
  ]
  return ifd
}

/**
 * Full EXIF payload. `settings` lets the EXIF editor override the defaults;
 * `{ device, gps, time }` — every field optional.
 */
export function buildExif(gps, date, settings = {}) {
  const device = settings.device ? splitDevice(settings.device) : guessDevice()
  const stamp = formatExifDate(date)
  return {
    '0th': {
      [piexif.ImageIFD.Make]: device.make,
      [piexif.ImageIFD.Model]: device.model,
      [piexif.ImageIFD.DateTime]: stamp,
      [piexif.ImageIFD.Software]: '16.7.2',
      [piexif.ImageIFD.Orientation]: 1,
    },
    Exif: {
      [piexif.ExifIFD.DateTimeOriginal]: stamp,
      [piexif.ExifIFD.DateTimeDigitized]: stamp,
      [piexif.ExifIFD.ColorSpace]: 1,
      [piexif.ExifIFD.ExifVersion]: '0232',
      [piexif.ExifIFD.LensMake]: device.make,
      [piexif.ExifIFD.LensModel]: `${device.model} back camera`,
      [piexif.ExifIFD.FocalLength]: [428, 100],
      [piexif.ExifIFD.FNumber]: [180, 100],
      [piexif.ExifIFD.ISOSpeedRatings]: 200,
    },
    GPS: buildGpsIfd(gps, date),
    '1st': {},
    thumbnail: null,
  }
}

/**
 * "Samsung Galaxy S25 Ultra" → { make: 'Samsung', model: 'Galaxy S25 Ultra' }
 * "Pixel 8 Pro" → { make: 'Google', model: 'Pixel 8 Pro' }
 *
 * The brand is derived from the device table rather than guessed from the
 * label prefix: Google models have no prefix at all, and Huawei is written
 * "Huawei …" in the UI but must read HUAWEI in the Make tag.
 */
const MAKE_ALIASES = { Huawei: 'HUAWEI' }

export function splitDevice(label) {
  const brand = brandForModel(label)
  const make = MAKE_ALIASES[brand] ?? brand
  let model = label
  for (const prefix of [brand, make]) {
    const rest = label.startsWith(`${prefix} `) ? label.slice(prefix.length + 1) : null
    // "Samsung Galaxy S25" → "Galaxy S25", but "OnePlus 13" must stay whole:
    // a bare number is not a model name.
    if (rest && rest.length > 3 && !/^\d+$/.test(rest)) {
      model = rest
      break
    }
  }
  return { make, model }
}

/** Draw a URL into a canvas and re-encode as JPEG data URL. */
export function toJpegDataUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d').drawImage(img, 0, 0)
      resolve(canvas.toDataURL('image/jpeg', 0.92))
    }
    img.onerror = () => reject(new Error('Failed to load image'))
    img.src = url
  })
}

/** data:[mime];base64,payload → Blob */
export function dataUrlToBlob(dataUrl) {
  const [meta, base64] = dataUrl.split(',')
  const mime = meta.match(/:(.*?);/)[1]
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

/** Plain anchor download. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, 200)
}

/** Are we embedded in a frame? Downloads are unreliable there. */
export function isInIframe() {
  if (typeof window === 'undefined') return false
  try {
    return window.top !== window.self
  } catch {
    return true // cross-origin parent: access itself threw
  }
}

/**
 * Save `photoUrl` with EXIF baked in.
 * Returns how it was delivered: 'share' | 'download' | 'manual'.
 */
export async function saveWithExif(photoUrl, sceneGps, filename, settings = {}) {
  const now = new Date()
  const name = filename || `im_busy_${formatFileTimestamp(now)}.jpg`

  const dataUrl = await toJpegDataUrl(photoUrl)
  const exifBytes = piexif.dump(buildExif(sceneGps, now, settings))

  let withExif
  try {
    withExif = piexif.insert(exifBytes, dataUrl)
  } catch {
    // Source JPEG already carried an APP1 segment piexif could not rewrite.
    withExif = piexif.insert(exifBytes, piexif.remove(dataUrl))
  }

  const blob = dataUrlToBlob(withExif)

  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], name, { type: 'image/jpeg' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] })
        return 'share'
      }
    } catch (err) {
      // User dismissed the sheet — not a failure, just stop.
      if (err.name === 'AbortError') throw err
    }
  }

  if (isInIframe()) {
    showManualSave(withExif)
    return 'manual'
  }

  downloadBlob(blob, name)
  return 'download'
}
