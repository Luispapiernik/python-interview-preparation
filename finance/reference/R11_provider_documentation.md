# R11 — Provider documentation

> Where the public documentation, test environments and test data of payment providers, networks and data sources are, and how each test environment produces a chosen result.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** G7, G12, G13, G17, C8.3, S8.3, B4 to B8, B10 to B13

---

## 1. How to read the tables

| Mark | Meaning |
|---|---|
| **S** | Title, address and content come from search results that show the provider's page. The page wasn't opened |
| **R** | The page was opened and read, for this page or for the lesson named |
| **L** | Address used in the lesson named in the row |
| **N** | Not found, or known only in general |

Documentation of providers changes without notice. Test values are quoted here only as examples of the mechanism. Take the values for your tests from the linked page on the day you write them.

**Rules for every test environment**

| Rule | Reason |
|---|---|
| Never use a real card number in a test environment | It isn't protected as in production, and several providers forbid it |
| Keep test and live keys, addresses and webhook secrets apart, one set per environment | A mixed pair fails at best, and charges a customer at worst |
| Test the money path with your own ledger | No provider's sandbox checks your postings |
| Don't measure speed or approval rates in a sandbox | Results are scripted, and no issuer takes part |
| Record real answers and replay them in your own tests | A test environment may be down or changed when your build runs |

## 2. Global payment providers

| Provider | Documentation | Test data | What decides the result | Mark |
|---|---|---|---|---|
| **Stripe** | [docs.stripe.com](https://docs.stripe.com/) | [Test cards](https://docs.stripe.com/testing), [overview](https://docs.stripe.com/testing/overview), [use cases](https://docs.stripe.com/testing-use-cases) | The card number, or a ready payment method such as `pm_card_visa`, which Stripe recommends for code. No load tests: the test environment has rate limits | R (test cards), S |
| Stripe, special areas | | [Billing with a simulated clock](https://docs.stripe.com/billing/testing), [Connect](https://docs.stripe.com/connect/testing) | Clock moved by you; test accounts | S |
| **Adyen** | [docs.adyen.com](https://docs.adyen.com/) | [Test cards](https://docs.adyen.com/development-resources/test-cards-and-credentials/test-card-numbers), [testing](https://docs.adyen.com/development-resources/testing), [chargebacks](https://docs.adyen.com/risk-management/disputes-api/test-applicable-dispute-reasons) | Card number; for some cases the name of the card holder | S |
| **Checkout.com** | [checkout.com/docs](https://www.checkout.com/docs) | [Test cards](https://www.checkout.com/docs/developer-resources/testing/test-cards) | Each card is tied to a response code, for example 10000 approved, 20005 declined | S |
| **Worldpay** | [docs.worldpay.com](https://docs.worldpay.com/access/products/payments/testing) | [Card payments](https://docs.worldpay.com/access/products/card-payments/testing), [older XML interface](https://docs.worldpay.com/apis/wpg/reference/testvalues) | Name of the card holder: `AUTHORISED`, `REFUSED`, `ERROR`. Separate cards for 3-D Secure | S |
| **Braintree** | [developer.paypal.com/braintree](https://developer.paypal.com/braintree/docs/reference/general/statuses) | [Testing reference](https://developer.paypal.com/braintree/docs/reference/general/testing/php/) | The **amount** for a transaction, the **card number** for a verification | S |
| **PayPal** | [developer.paypal.com](https://developer.paypal.com/) | Page for card tests not confirmed | | N |

G12.2 explains what a good test mode offers. G13.2 to G13.6 describe the companies.

### Webhooks in tests

| Provider | How to receive events while you develop | Mark |
|---|---|---|
| Stripe | The command-line tool forwards events to a local address (`stripe listen --forward-to …`) and can trigger single events | S |
| Adyen | "Test configuration" in the test account; [log of the last 30 days](https://docs.adyen.com/development-resources/logs-resources/webhook-event-logs). Webhooks and their HMAC keys must be created again for the live account | S |
| Checkout.com | [Receive webhooks](https://www.checkout.com/docs/developer-resources/event-notifications/receive-webhooks.md) | L G12.3 |
| Wompi, Bold | Own event address for the test environment; Bold can simulate the delivery | S |

### Finding the pages you need most

| Subject | Stripe | Adyen | Checkout.com |
|---|---|---|---|
| Life of a payment | [PaymentIntents](https://docs.stripe.com/payments/paymentintents/lifecycle) | [Result codes](https://docs.adyen.com/online-payments/build-your-integration/payment-result-codes) | Main documentation |
| Repeated requests | [Idempotent requests](https://docs.stripe.com/api/idempotent_requests) | [API idempotency](https://docs.adyen.com/development-resources/api-idempotency) | [Idempotency](https://www.checkout.com/docs/developer-resources/api/idempotency) |
| Webhooks | [Endpoint](https://docs.stripe.com/webhooks) | [Troubleshoot](https://docs.adyen.com/development-resources/webhooks/troubleshoot) | [Receive](https://www.checkout.com/docs/developer-resources/event-notifications/receive-webhooks.md) |
| Refunds | [Refunds](https://docs.stripe.com/refunds) | [Refund](https://docs.adyen.com/online-payments/refund), [reversal](https://docs.adyen.com/online-payments/reversal) | Main documentation |
| Disputes | [How disputes work](https://docs.stripe.com/disputes/how-disputes-work) | [Visa](https://docs.adyen.com/risk-management/chargeback-guidelines/visa-chargebacks), [Mastercard](https://docs.adyen.com/risk-management/chargeback-guidelines/mastercard-chargebacks) | Main documentation |
| Settlement data | [Balances](https://docs.stripe.com/payments/balances) (R) | [Settlement details report](https://docs.adyen.com/reporting/settlement-reconciliation/transaction-level/settlement-details-report) (R) | Main documentation |
| Platforms | [Connect: charges](https://docs.stripe.com/connect/charges), [balances](https://docs.stripe.com/connect/account-balances) | [Rolling reserve](https://docs.adyen.com/platforms/managed-risk/rolling-reserve) | Main documentation |
| Several processors | [Orchestration](https://docs.stripe.com/payments/orchestration) (R; private preview) | | |

These addresses come from the lessons of G9, G12 and G13 (mark **L**). `(R)` = opened.

## 3. Card networks and issuing

| Source | What you find | How to test | Mark |
|---|---|---|---|
| **Visa Developer** | [Quick start](https://developer.visa.com/pages/working-with-visa-apis/visa-developer-quick-start-guide), one project per set of APIs | Free sandbox; test data are generated per project. It isn't connected to the network. Certification and production need a contract | S |
| **Mastercard Developers** | [Quick start](https://developer.mastercard.com/platform/documentation/quick-start-guide/) and one guide per API | Sandbox with fixed answers; requests signed with OAuth 1.0a. Some APIs use OAuth 2.0 or need encrypted contents | S |
| **Mastercom**, disputes at Mastercard | [Quick start](https://developer.mastercard.com/mastercom/documentation/quick-start-guide/) | As above | S |
| **Visa** and **Mastercard rules** | Public rulebooks on the sites of both companies | | L G8.3 |
| **Marqeta**, issuing | [Core API](https://www.marqeta.com/docs/core-api/introduction), [quick start](https://www.marqeta.com/docs/developer-guides/core-api-quick-start) | [Simulated card transactions](https://www.marqeta.com/docs/core-api/simulations-card-transactions): authorisation and other event types by API call. Public sandbox for one user, private one for teams | S |
| **Stripe Issuing** | [Real-time authorisations](https://docs.stripe.com/issuing/controls/real-time-authorizations) | Test mode of Stripe | L G11 |
| **EMVCo** | [Specifications](https://www.emvco.com/specifications/), free | Some test material is limited to subscribers | S |

Visa and Mastercard don't offer private developers a test connection for authorisations (`0100`), as far as their public portals show (*inferred*). For that you build your own simulator: project B4 with R2 and R4.

## 4. Banks, transfers and messages

| Source | What you find | How to test | Mark |
|---|---|---|---|
| **ISO 20022** | [Catalogue of messages](https://www.iso20022.org/iso-20022-message-definitions) with schemas, free | Validate your XML against the schema of your version. That proves the form only | S |
| **SIX, Swiss Payment Standards and QR-bill** | [Download centre](https://www.six-group.com/en/products-services/banking-services/payment-standardization/downloads-faq/download-center.html), sample files, checklists | Three [validation portals](https://www.six-group.com/en/products-services/banking-services/payment-standardization/expertise/tools.html): customer files (`pain.001`, after registration, answers with a `pain.002`), QR code (text or image), and messages between banks (institutions only). **Only artificial data.** A bank's own test platform comes after that (S8.3) | R |
| SIX, test cases for the QR-bill | [For senders and receivers of invoices](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/introduction-script-invoice-issuers-recipients-en.pdf), [for banks](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/introduction-script-financial-institutions-en.pdf) | Version 1.1 of April 2021: the cases are still useful, the address types and the rule for EUR have changed (R5 §5.4) | R (first document), S |
| **bLink** | [Developers](https://blink.six-group.com/en/for-developers), [API reference](https://docs.blink.six-group.com/api-reference/introduction) | [Simulators](https://docs.blink.six-group.com/docs/testing-infrastructure/su-testing/) with invented data; access on request, with client certificates (mutual TLS) | R (testing), S |
| **Swift** | [Developer portal](https://developer.swift.com/apis/payment-pre-validation-api), API catalogue | Sandbox for first steps; tests for approval run in Swift's pilot environment | S |
| **EPC** | [Rulebooks and guidelines](https://www.europeanpaymentscouncil.eu/), free | No test environment; operators and banks have them | L G19.3 |
| **UK Open Banking** | [Standard 4.0.1](https://standards.openbanking.org.uk/api-specifications/latest/), [specifications with OpenAPI files](https://openbankinguk.github.io/read-write-api-site3/v4.0/) | Test environment not checked | S |
| **Pix**, Brazil | [Directory API (DICT)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/API-DICT.html), version 2.13.0, public text | Tests only for institutions. The text is the best public model for a key directory: B8 | R |
| **BIS Nexus** | [Guide to messages and roles](https://docs.bis.org/nexus/messaging-and-translation/message-pacs.002-payment-status-report) | A design document, with sample messages | L G7 |
| **Bre-B**, Colombia | Rulebooks DSP-465, 470 and 471: R8 | Test environments of DICE and MOL are for system operators and their participants | R |

## 5. Colombia

| Provider | Documentation and test page | What decides the result | Mark |
|---|---|---|---|
| **Wompi** | [Test data](https://docs.wompi.co/docs/en/datos-de-prueba-en-sandbox), [environments and keys](https://docs.wompi.co/docs/en/ambientes-y-llaves), [events](https://docs.wompi.co/docs/en/eventos) | Card number; Nequi phone number; for PSE the bank code: `1` approves, `2` declines. Test keys begin with `pub_test_` and `prv_test_` | S |
| **Bold** | [developers.bold.co](https://developers.bold.co/pagos-en-linea/llaves-de-integracion), [test environment](https://www.developers.bold.co/pagos-en-linea/boton-de-pagos/ambiente-pruebas), [API sandbox](https://developers.bold.co/api-integrations/integration-sandbox) | Listed test data per method; other data are declined. The page shows a yellow label "Modo de pruebas" | S |
| **ePayco** | [Test methods](https://docs.epayco.com/docs/medios-de-pruebas-1) | One card per state: accepted, insufficient funds, failed, pending | S |
| **Mercado Pago** | [Test cards](https://www.mercadopago.com.co/developers/es/docs/your-integrations/test/cards), [test purchase](https://www.mercadopago.com.co/developers/es/docs/checkout-api-payments/integration-test/make-test-purchase) | Name of the card holder: `APRO`, `FUND` and others | S |
| **PayU Latam** | [Test your solution](https://developers.payulatam.com/latam/es/docs/getting-started/test-your-solution.html) | Test cards per country; a separate guide for PSE | S |
| **Kushki** | [Test data for Colombia](https://docs.kushki.com/co/getting-started/testing-your-integration/) | Card number; separate data for 3-D Secure | S |

For PSE, look in these pages for **the pending state**: the customer leaves for the bank and the answer comes later. ePayco lists a card for it. C8.3 compares the environments.

## 6. Switzerland

| Provider | Documentation and test page | What decides the result | Mark |
|---|---|---|---|
| **Datatrans** | [Start](https://docs.datatrans.ch/docs/getting-started), [test data](https://docs.datatrans.ch/docs/testing-credentials), [endpoints](https://docs.datatrans.ch/docs/api-endpoints) | Card number **and amount**: ranges of amounts produce approval or refusal. TWINT tests need a special app and a Swiss mobile number | R (test data), S |
| **Saferpay** (Worldline) | [JSON API](https://saferpay.github.io/jsonapi), [test cards](https://saferpay.github.io/sndbx/paymentmeans.html), [test account](https://worldline.com/de-ch/home/top-navigation/developers/e-commerce-developer/testaccount), [TWINT](https://saferpay.github.io/sndbx/Twint.html) | Test cards in the documentation; base address `test.saferpay.com/api` | R (test cards, TWINT), S |
| **PostFinance Checkout** | [Technical documentation](https://checkout.postfinance.ch/doc), [developer portal](https://developer.postfinance.ch/) | Free account in simulation mode, with simulators for each method | S |
| **Payrexx** | [Testing](https://docs.payrexx.com/merchant/english/payment/testing) | Test mode. TWINT, PostFinance Pay and invoice always answer "Confirmed" | R |
| **TWINT**, direct | Technical documents for direct integration weren't found on a public page | | N |

⚠️ A test method that always confirms can't show you a refusal, a timeout or a late answer. Produce these in your own simulator.

## 7. Reference data and lists

| Data | Source | Format | Mark |
|---|---|---|---|
| Currencies | [ISO 4217 list one](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml), [overview with history and amendments](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) | XML, XLS. List one is of 17 September 2026 | R (list one) |
| LEI | [GLEIF API](https://www.gleif.org/en/lei-data/gleif-api) | JSON, no key | S |
| Swiss banks and reachability | [Bank Master](https://www.six-group.com/en/products-services/banking-services/interbank-clearing/online-services/download-bank-master.html), [CSV](https://api.six-group.com/api/epcd/bankmaster/v3/bankmaster_V3.csv) | CSV, JSON, no login. One row per IID, with columns for RTGS, instant payments and euroSIC | R |
| Closing days of SIC, euroSIC and instant payments | [CSV](https://api.six-group.com/api/epcd/clearingday/v1/calendar.csv), [JSON](https://api.six-group.com/api/epcd/clearingday/v1/calendar) | CSV, JSON, no login, about four months ahead | R |
| Swiss companies | [Zefix](https://www.zefix.admin.ch/en/search/entity/welcome) | Web, REST API | S |
| Euro reference rates | [ECB page](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html), [data API](https://data.ecb.europa.eu/help/api/data) | XML, CSV. Updated about 16:00 Central European Time, for information only | S |
| Swiss franc rates and statistics | [SNB data portal, API](https://data.snb.ch/en/help_api) | CSV, JSON | S |
| Colombian peso, TRM | [SFC page](https://www.superfinanciera.gov.co/publicaciones/60819/trm/), with a link to the open-data portal | Web, open data | S |
| Sanctions, UN | [Consolidated list](https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list) | XML, HTML, PDF | S |
| Sanctions, US | [OFAC lists](https://ofac.treasury.gov/other-ofac-sanctions-lists), [data files](https://sanctionslist.ofac.treas.gov/Home/static/consolidated.html) | XML, CSV | S |
| Sanctions, Switzerland | [SECO](https://www.seco.admin.ch/en/searching-for-subjects-sanctions) | Search, download | S |
| Sanctions, EU | Address of the current file not confirmed; may ask for an account | XML | N |
| Interchange tables | Visa and Mastercard publish regional tables | PDF | L G8.7 |

Use a downloaded list with its date, its checksum and an owner. G18.3 explains why a sanctions list that is one day old can be too old.

## 8. Infrastructure for your projects

| Tool | Use | Documentation | Mark |
|---|---|---|---|
| PostgreSQL | Ledger, constraints, locks | [Current manual](https://www.postgresql.org/docs/current/) | L G14.1 |
| TigerBeetle | A database made for debits and credits | [Documentation](https://docs.tigerbeetle.com/single-page/) | L G14 |
| Standard Webhooks | Signature format for your own webhooks | [Specification](https://github.com/standard-webhooks/standard-webhooks) | L G12.3 |
| CloudEvents | Envelope for events | [Specification](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md) | L G15.8 |
| AWS Payment Cryptography | Shows the operations of an HSM as an API: PIN, CVV, keys | [Issuer functions](https://docs.aws.amazon.com/payment-cryptography/latest/userguide/use-cases-issuers.generalfunctions.icvv.html) | L G10 |

## 9. Which sandbox for which project

| Project | Useful public source | What you must simulate yourself |
|---|---|---|
| B3, transfers | ISO 20022 schemas | Clearing house, settlement, a bank without liquidity |
| B4, card authorisation | Marqeta's simulations as a model of the events | Terminal, acquirer, scheme, issuer, lost answers |
| B5, gateway | Stripe, Adyen | Duplicated webhooks, a process killed in the middle |
| B6, acquiring | Adyen's settlement report as a model | Clearing files, disputes, reserves |
| B7, reconciliation | Settlement report of a provider plus a `camt.053` sample | Planted differences |
| B8, QR and directory | Pix directory API, EMVCo QR specification | Directory, change of provider |
| B10, orchestration | Two providers from section 2 | An outage of ten minutes |
| B11, Bre-B participant | DSP-465 and its annexes (R8) | DICE, MOL, time limits |
| B12, QR-bill to booking | SIX samples and validation portals | Payments with wrong or missing references |
| B13, compliance | Sanctions lists, GLEIF, Zefix | Customers and payments: always synthetic |

## 10. Test cases that every integration needs

Tick each one for each provider. If the provider can't produce it, note "own simulator".

| No. | Case | Expected in your system | Lesson |
|---|---|---|---|
| 1 | Approved, then captured in full and in part | One charge, right amounts in the ledger | G9.3 |
| 2 | Declined, final reason | No retry | G12.7 |
| 3 | Declined, temporary reason | Retry within the limits of the scheme | G12.7 |
| 4 | 3-D Secure: without challenge, with challenge, broken off | Three different states, proof stored | G10.5 |
| 5 | **No answer** (timeout) | State "unknown", query, no second charge | G9.7, G15.3 |
| 6 | The same request twice | The same result, one charge | G15.3 |
| 7 | Webhook twice, late, in the wrong order, with a wrong signature | One effect; the last one refused | G12.3 |
| 8 | Refund in full, in part, twice, larger than the sale | Refused where the sum exceeds the capture | G9.6 |
| 9 | Dispute won, dispute lost | Postings of R1, fee included | G9.8 |
| 10 | Delayed method: pending for hours, then paid or expired | Goods wait for the final event | G6.9 |
| 11 | Settlement report with a fee change and a missing line | Difference found on the same day | G9.10 |
| 12 | Key of the wrong environment | Refused at start, not at the first payment | G12.2 |

## 11. What to write down for each provider

| Field | Example (invented) |
|---|---|
| Legal entity in our contract | Provider Europe Ltd |
| Environments and base addresses | Test, live |
| API version and how it is pinned | Header, `2026-10-01` |
| Authentication | Secret key; rotation every 6 months |
| Time limit and retry policy | 20 seconds; same idempotency key |
| How long an idempotency key lives | 24 hours |
| Webhook: signature, retry period, addresses | HMAC; 3 days |
| Reports: format, time, time zone | CSV, 04:00 UTC |
| Status page and support channel | Link, contract number |
| Change log: who reads it | A named person |
| Last checked | 22 December 2026 |

## Sources

- The addresses in the tables are the sources. Mark S: search results of 22 December 2026, the pages weren't opened. Addresses marked L were used in the lessons named. Mark R: opened on 22 or 23 December 2026, for the Swiss providers in S8.3.
- The statement that Bre-B's test environments are for operators and participants: DSP-471 of 24 November 2026, read directly (R8).
- That no private test connection to the card networks exists is *inferred*: the public portals of Visa and Mastercard offer APIs for services around the payment, and Visa's developer community says that its test data aren't connected to the network.
- Sections 9 to 11 are a proposal of this curriculum.

Checked on 22 and 23 December 2026.
