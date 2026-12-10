import type { ProductOptions } from './product-options'

export type Temperature = 'hot' | 'iced'
export type Category = 'coffee' | 'matcha' | 'specialty'

export interface MenuItem {
  id: string
  name: string
  modifier?: string
  description?: string
  category: Category
  hasTemperature: boolean
  hotPrice?: number
  icedPrice?: number
  fixedPrice?: number
  stock: number
  unit: string
  lowStockThreshold: number
  /** Milk / sweetness choices offered when ordering */
  options?: ProductOptions
}

export interface CartItem {
  cartId: string
  menuItemId: string
  displayName: string
  temperature?: Temperature
  price: number
  quantity: number
  /** Picked choices, e.g. ['Oat milk', 'Less sweet'] */
  options?: string[]
}

export interface OrderItem {
  menuItemId: string
  displayName: string
  temperature?: Temperature
  price: number
  quantity: number
  options?: string[]
}

export interface CompletedOrder {
  id: string
  orderNumber: number
  customerName?: string
  items: OrderItem[]
  subtotal: number
  total: number
  timestamp: string
}
