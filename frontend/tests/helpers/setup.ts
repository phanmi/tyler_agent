import { beforeEach } from 'vitest'
import { givePage } from './pageLayout'

// Every test starts on a page as wide as a desktop window. A test of the phone layout calls
// givePage('phone') before it renders.
beforeEach(() => {
  givePage('desktop')
})
