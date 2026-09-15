/**
 * Test: venue_type keyword extraction — Gedung / Hotel / Resto / Rumah
 * Run: npx tsx src/test_venue.ts
 */
import { handleChat } from './lib/chat-engine'
import { INDUSTRY_TEMPLATES } from './lib/industry-templates'

const preset = INDUSTRY_TEMPLATES.wedding_decor

const testCases = [
  // Hotel
  { msg: 'mau wedding di hotel', expected: 'Hotel' },
  { msg: 'nikahan di resort bali', expected: 'Hotel' },
  { msg: 'acara di penginapan', expected: 'Hotel' },
  // Resto
  { msg: 'lamaran di resto', expected: 'Resto' },
  { msg: 'resepsi di restoran', expected: 'Resto' },
  { msg: 'acara di cafe', expected: 'Resto' },
  // Gedung
  { msg: 'nikahan di gedung', expected: 'Gedung' },
  { msg: 'wedding di ballroom', expected: 'Gedung' },
  { msg: 'acara di masjid', expected: 'Gedung' },
  // Rumah
  { msg: 'lamaran di rumah aja', expected: 'Rumah' },
  { msg: 'di taman belakang', expected: 'Rumah' },
  { msg: 'outdoor aja', expected: 'Rumah' },
]

let passed = 0
let failed = 0

console.log('🧪 Testing venue_type keyword detection\n')
console.log('─'.repeat(60))

for (const tc of testCases) {
  const history = [
    { role: 'user', content: 'halo' },
    { role: 'assistant', content: 'Halo Kak!' },
  ]

  const result = handleChat(tc.msg, history, null, {
    fields: preset.fields,
    templates: {
      greeting: preset.default_greeting,
      followup: preset.default_followup,
      completion: preset.default_completion,
    },
    pricelist_links: preset.default_pricelist_links,
    business_name: 'Test Decor',
  })

  const venueValue = result.leadData.field_values?.venue_type || '(not detected)'
  const ok = venueValue === tc.expected

  if (ok) {
    passed++
    console.log(`  ✅ "${tc.msg}" → ${venueValue}`)
  } else {
    failed++
    console.log(`  ❌ "${tc.msg}" → ${venueValue} (expected: ${tc.expected})`)
  }
}

console.log('─'.repeat(60))
console.log(`\n📊 Results: ${passed} passed, ${failed} failed out of ${testCases.length} tests`)

if (failed > 0) {
  process.exit(1)
} else {
  console.log('\n🎉 All venue_type detection tests PASSED!')
}
