import { describe, expect, it } from 'vitest'
import { esc } from '../src/utils/html.js'

describe('esc', () => {
  it('neutralises the five HTML metacharacters', () => {
    expect(esc('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(esc(`Search address, e.g. "Times Square"`)).toBe(
      'Search address, e.g. &quot;Times Square&quot;',
    )
    expect(esc("it's & it's")).toBe('it&#39;s &amp; it&#39;s')
  })

  it('renders product copy that contains quotes without breaking an attribute', () => {
    expect(esc('输入地址搜索，如"北京国贸"')).toBe('输入地址搜索，如&quot;北京国贸&quot;')
  })

  it('handles null and undefined', () => {
    expect(esc(null)).toBe('')
    expect(esc(undefined)).toBe('')
  })
})
