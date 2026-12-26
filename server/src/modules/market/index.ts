/**
 * Public interface of the Local Market module.
 *
 * Owns the `market` schema and the store, product, media and public catalogue
 * services. Other modules import from this file only; the schema stays private
 * to the module.
 */
export { MarketStoresService, STORE_AUDIT_ACTIONS } from "./stores.service"
export type { CreateStoreInput, StoreReadInput, UpdateStoreInput } from "./stores.service"
export { MarketProductsService, PRODUCT_AUDIT_ACTIONS } from "./products.service"
export type {
  CreateProductInput,
  InventoryAdjustInput,
  InventoryReadInput,
  ProductActionInput,
  ProductReadInput,
  UpdateProductInput,
} from "./products.service"
export { MarketMediaService, PRODUCT_MEDIA_AUDIT_ACTIONS } from "./media.service"
export type {
  AddProductMediaInput,
  AddProductMediaResult,
  BeginProductMediaUploadInput,
} from "./media.service"
export { MarketCatalogueService } from "./catalogue.service"
export {
  boundDeliveryItemSummary,
  buildDeliveryItemSummary,
  listDeliveryRequestPoolCandidates,
} from "./delivery-pool"
export type { DeliveryPoolReadInput } from "./delivery-pool"
export { assignOrderRider, getOrderDispatchContext } from "./dispatch"
export type { AssignedOrderRider, AssignOrderRiderInput, OrderDispatchContext } from "./dispatch"
export { resolveOrderMessagingContextInTransaction } from "./messaging-context"
export type { OrderMessagingContext } from "./messaging-context"
export { recordOrderDeliveryCompleted } from "./delivery-lifecycle"
export type {
  OrderDeliveryLifecycleInput,
  OrderDeliveryLifecycleResult,
} from "./delivery-lifecycle"
export type {
  BrowseCatalogueProductsInput,
  BrowseCatalogueStoresInput,
  PublicCatalogueReadInput,
  PublicProductPage,
  PublicStorePage,
} from "./catalogue.service"
export type { MarketActor, MarketContext } from "./actor"
export { entityEtag } from "./etag"
export { CART_AUDIT_ACTIONS, MarketCartService } from "./cart.service"
export type {
  AddCartItemInput,
  CheckoutCart,
  RemoveCartItemInput,
  UpdateCartItemInput,
} from "./cart.service"
export {
  GeoMarketDistanceProvider,
  MARKET_DISTANCE_PROVIDER,
  UnavailableMarketDistanceProvider,
} from "./delivery-distance"
export type {
  MarketDistanceInput,
  MarketDistanceProvider,
  MarketDistanceResult,
} from "./delivery-distance"
export { MarketCheckoutService } from "./checkout.service"
export type { CheckoutSummaryInput, PreparedCheckout } from "./checkout.service"
export { loadDeliveryFeeConfigurations, loadSellerCommissionConfigurations } from "./pricing-config"
export { FeeConfigService } from "./fee-config.service"
export type {
  CreateDeliveryFeeConfigurationInput,
  CreateSellerCommissionConfigurationInput,
  FeeConfigAuditContext,
  ListFeeConfigurationsInput,
} from "./fee-config.service"
export { MarketOrdersService, ORDER_AUDIT_ACTIONS } from "./orders.service"
export { MarketRatingsService } from "./ratings.service"
export type {
  MarketRatingSummaryInput,
  ModerateOrderRatingInput,
  OrderRatingsInput,
  PostOrderRatingResponseInput,
  RiderRatingStats,
  SubmitOrderRatingInput,
} from "./ratings.service"
export { MarketAnalyticsService } from "./merchant-analytics.service"
export type { MerchantAnalyticsInput } from "./merchant-analytics.service"
export type {
  CancelOrderInput,
  ConfirmOrderInput,
  FundOrderInput,
  ListOrdersInput,
  OrderPage,
  OrderReadInput,
  PlaceOrderInput,
  SettlementOrderInput,
  SystemOrderReleaseInput,
  SystemOrderReleaseResult,
} from "./orders.service"
export { MarketSellerOrdersService, SELLER_ORDER_AUDIT_ACTIONS } from "./seller-orders.service"
export type {
  CancelSellerOrderInput,
  ListSellerOrdersInput,
  SellerOrderActionInput,
  SellerOrderPage,
  SellerOrderReadInput,
} from "./seller-orders.service"
export { MarketInvoicesService, INVOICE_AUDIT_ACTIONS } from "./invoices.service"
export type { IssueOrderInvoiceInput, ReadOrderInvoiceInput } from "./invoices.service"
export {
  commitOrderInventory,
  releaseOrderInventory,
  reserveOrderInventory,
} from "./inventory.service"
export type {
  OrderStockChangeResult,
  OrderStockInput,
  OrderStockItem,
  OrderStockReleaseInput,
} from "./inventory.service"
export {
  BUYER_CANCELLABLE_ORDER_STATUSES,
  FULFILMENT_TRANSITIONS,
  INVOICE_ISSUABLE_ORDER_STATUSES,
  ORDER_TRANSITIONS,
  SELLER_CANCELLABLE_ORDER_STATUSES,
  canBuyerCancelOrder,
  canIssueOrderInvoice,
  canSellerAcceptOrder,
  canSellerCancelOrder,
  canTransitionFulfilment,
  canTransitionOrder,
  encodeOrderListCursor,
  lineSubtotalAmount,
  normaliseDeliveryAddress,
  normaliseOrderCancelReason,
  orderInvoiceReference,
  parseOrderListCursor,
  sumLineSubtotals,
  totalOrderWeightKg,
} from "./domain/orders"
export type { OrderListCursor } from "./domain/orders"
export {
  PRODUCT_MEDIA_KEY_MAX_LENGTH,
  PRODUCT_MEDIA_UPLOAD_TTL_SECONDS,
  PRODUCT_TRANSITIONS,
  MarketValidationError,
  buildProductMediaKey,
  canTransitionProduct,
  containsPrivateReference,
  encodeProductCatalogueCursor,
  encodeStoreCatalogueCursor,
  isSafePublicMediaKey,
  isUuid,
  normaliseProductDescription,
  normaliseProductSku,
  normaliseProductTitle,
  normaliseStoreCategoryId,
  normaliseStoreDescription,
  normaliseStoreName,
  parseProductCatalogueCursor,
  parseStoreCatalogueCursor,
  publicMediaObjectKey,
  publicProductMediaKey,
  validateProductMediaKey,
  validateProductMediaUpload,
  validateProductTaxonomyBinding,
  validateStoreCategoryNode,
} from "./domain/catalogue"
export type {
  NormalisedProductTaxonomyBinding,
  ProductAttributeMap,
  ProductAttributeValue,
  ProductCatalogueCursor,
  ProductTaxonomyBindingInput,
  StoreCatalogueCursor,
  TaxonomyAttributeSnapshot,
  TaxonomyNodeSnapshot,
  TaxonomySnapshot,
} from "./domain/catalogue"
