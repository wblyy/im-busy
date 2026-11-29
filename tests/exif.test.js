import { describe, expect, it } from 'vitest'
import piexif from 'piexifjs'
import {
  buildExif,
  buildGpsIfd,
  dataUrlToBlob,
  decToDms,
  formatExifDate,
  formatFileTimestamp,
  formatGpsDate,
  guessDevice,
  splitDevice,
} from '../src/services/exif.js'

describe('EXIF building', () => {
  it('converts decimal degrees to EXIF rationals', () => {
    expect(decToDms(22.5431)).toEqual([
      [22, 1],
      [32, 1],
      [3516, 100],
    ])
  })

  it('formats the three date flavours used in EXIF', () => {
    const d = new Date(2026, 10, 30, 9, 41, 5)
    expect(formatExifDate(d)).toBe('2026:11:30 09:41:05')
    expect(formatGpsDate(d)).toBe('2026:11:30')
    expect(formatFileTimestamp(d)).toBe('20261130_094105')
  })

  it('writes GPS hemisphere refs and altitude', () => {
    const gps = buildGpsIfd({ lat: -33.8688, lng: -70.6693, alt: -12 }, new Date(2026, 0, 2, 3, 4, 5))
    expect(gps[piexif.GPSIFD.GPSLatitudeRef]).toBe('S')
    expect(gps[piexif.GPSIFD.GPSLongitudeRef]).toBe('W')
    expect(gps[piexif.GPSIFD.GPSAltitudeRef]).toBe(1)
    expect(gps[piexif.GPSIFD.GPSAltitude]).toEqual([1200, 100])
    expect(gps[piexif.GPSIFD.GPSDateStamp]).toBe('2026:01:02')
  })

  it('builds a complete IFD structure that piexif can dump', () => {
    const exif = buildExif({ lat: 31.2304, lng: 121.4737, alt: 15 }, new Date(2026, 10, 30, 9, 41, 5))
    expect(exif['0th'][piexif.ImageIFD.Make]).toBeTruthy()
    expect(exif.Exif[piexif.ExifIFD.DateTimeOriginal]).toBe('2026:11:30 09:41:05')
    expect(exif.Exif[piexif.ExifIFD.ExifVersion]).toBe('0232')
    expect(() => piexif.dump(exif)).not.toThrow()
  })

  it('honours a device override, matching make and model', () => {
    const exif = buildExif({ lat: 0, lng: 0 }, new Date(), { device: 'Samsung Galaxy S25 Ultra' })
    expect(exif['0th'][piexif.ImageIFD.Make]).toBe('Samsung')
    expect(exif['0th'][piexif.ImageIFD.Model]).toBe('Galaxy S25 Ultra')
    expect(exif.Exif[piexif.ExifIFD.LensModel]).toBe('Galaxy S25 Ultra back camera')
  })

  it('honours a HUAWEI-style device label', () => {
    const exif = buildExif({ lat: 0, lng: 0 }, new Date(), { device: 'Huawei Mate 70 Pro' })
    expect(exif['0th'][piexif.ImageIFD.Make]).toBe('HUAWEI')
    expect(exif['0th'][piexif.ImageIFD.Model]).toBe('Mate 70 Pro')
  })

  it('maps every brand in the picker to a sensible Make', () => {
    expect(splitDevice('Pixel 8 Pro')).toEqual({ make: 'Google', model: 'Pixel 8 Pro' })
    expect(splitDevice('Galaxy S24 Ultra')).toEqual({ make: 'Apple', model: 'Galaxy S24 Ultra' })
    expect(splitDevice('iPhone 15 Pro')).toEqual({ make: 'Apple', model: 'iPhone 15 Pro' })
    expect(splitDevice('Huawei Mate 70 Pro')).toEqual({ make: 'HUAWEI', model: 'Mate 70 Pro' })
    expect(splitDevice('Redmi K70 Pro')).toEqual({ make: 'Xiaomi', model: 'Redmi K70 Pro' })
    expect(splitDevice('OnePlus 13')).toEqual({ make: 'OnePlus', model: 'OnePlus 13' })
  })

  it('guesses a plausible device from the UA', () => {
    const device = guessDevice()
    expect(device.make.length).toBeGreaterThan(0)
    expect(device.model.length).toBeGreaterThan(0)
  })

  it('turns a data URL into a Blob with the right mime', async () => {
    const blob = dataUrlToBlob('data:image/jpeg;base64,/9j/4AAQ')
    expect(blob.type).toBe('image/jpeg')
    expect(blob.size).toBeGreaterThan(0)
  })
})
