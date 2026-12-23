# R12 — Operating data

> Currencies with decimals, opening hours and cut-offs, amount and time limits, business calendars, and the changes already announced, with code that uses them.

**Level:** reference · **Version:** 1, 23 December 2026 · **Used by:** G2.7, G5.9, G6.4, G9.5, G14.6, G15.5, G15.8, G16.6, C3.6, C8.2, S8.2

---

## 1. How to use this page

| Rule | Reason |
|---|---|
| Copy the data into tables with "valid from", source and version | Every value here changes |
| A missing value stops the program | A silent default of "2 decimals" or "open" costs money |
| Keep a cut-off with its time zone | UTC times move twice a year |
| Check one year ahead: calendars, limits in index units | They are published late in the year |
| Your bank's own limits and cut-offs come first | They are stricter than those of the system |

```sql
CREATE TABLE operating_value (
    system      text NOT NULL,             -- 'SIC', 'BRE-B'
    item        text NOT NULL,             -- 'customer_cut_off', 'max_amount'
    valid_from  date NOT NULL,
    value       text NOT NULL,             -- '17:00', '12110000'
    unit        text NOT NULL,             -- 'Europe/Zurich', 'COP'
    source_url  text NOT NULL,
    checked_on  date NOT NULL,
    PRIMARY KEY (system, item, valid_from)
);
CREATE TABLE closing_day (
    system      text NOT NULL,
    day         date NOT NULL,
    name        text NOT NULL,
    version     int  NOT NULL,
    PRIMARY KEY (system, day, version)
);
```

## 2. Currencies

ISO 4217, state of December 2026. The number is written with three digits, also `008`. In bold: not two decimals.

| Code | No. | Currency | Decimals | Code | No. | Currency | Decimals |
|---|---|---|---|---|---|---|---|
| AED | 784 | UAE dirham | 2 | LYD | 434 | Libyan dinar | **3** |
| AFN | 971 | Afghan afghani | 2 | MAD | 504 | Moroccan dirham | 2 |
| ALL | 008 | Albanian lek | 2 | MDL | 498 | Moldovan leu | 2 |
| AMD | 051 | Armenian dram | 2 | MGA | 969 | Malagasy ariary | 2 |
| AOA | 973 | Angolan kwanza | 2 | MKD | 807 | Macedonian denar | 2 |
| ARS | 032 | Argentine peso | 2 | MMK | 104 | Myanmar kyat | 2 |
| AUD | 036 | Australian dollar | 2 | MNT | 496 | Mongolian tögrög | 2 |
| AWG | 533 | Aruban florin | 2 | MOP | 446 | Macau pataca | 2 |
| AZN | 944 | Azerbaijani manat | 2 | MRU | 929 | Mauritanian ouguiya | 2 |
| BAM | 977 | Bosnian convertible mark | 2 | MUR | 480 | Mauritian rupee | 2 |
| BBD | 052 | Barbados dollar | 2 | MVR | 462 | Maldivian rufiyaa | 2 |
| BDT | 050 | Bangladeshi taka | 2 | MWK | 454 | Malawian kwacha | 2 |
| BHD | 048 | Bahraini dinar | **3** | MXN | 484 | Mexican peso | 2 |
| BIF | 108 | Burundian franc | **0** | MYR | 458 | Malaysian ringgit | 2 |
| BMD | 060 | Bermudian dollar | 2 | MZN | 943 | Mozambican metical | 2 |
| BND | 096 | Brunei dollar | 2 | NAD | 516 | Namibian dollar | 2 |
| BOB | 068 | Bolivian boliviano | 2 | NGN | 566 | Nigerian naira | 2 |
| BRL | 986 | Brazilian real | 2 | NIO | 558 | Nicaraguan córdoba | 2 |
| BSD | 044 | Bahamian dollar | 2 | NOK | 578 | Norwegian krone | 2 |
| BTN | 064 | Bhutanese ngultrum | 2 | NPR | 524 | Nepalese rupee | 2 |
| BWP | 072 | Botswana pula | 2 | NZD | 554 | New Zealand dollar | 2 |
| BYN | 933 | Belarusian rouble | 2 | OMR | 512 | Omani rial | **3** |
| BZD | 084 | Belize dollar | 2 | PAB | 590 | Panamanian balboa | 2 |
| CAD | 124 | Canadian dollar | 2 | PEN | 604 | Peruvian sol | 2 |
| CDF | 976 | Congolese franc | 2 | PGK | 598 | Papua New Guinean kina | 2 |
| CHF | 756 | Swiss franc | 2 | PHP | 608 | Philippine peso | 2 |
| CLP | 152 | Chilean peso | **0** | PKR | 586 | Pakistani rupee | 2 |
| CNY | 156 | Chinese yuan | 2 | PLN | 985 | Polish złoty | 2 |
| COP | 170 | Colombian peso | 2 | PYG | 600 | Paraguayan guaraní | **0** |
| CRC | 188 | Costa Rican colón | 2 | QAR | 634 | Qatari riyal | 2 |
| CUP | 192 | Cuban peso | 2 | RON | 946 | Romanian leu | 2 |
| CVE | 132 | Cape Verde escudo | 2 | RSD | 941 | Serbian dinar | 2 |
| CZK | 203 | Czech koruna | 2 | RUB | 643 | Russian rouble | 2 |
| DJF | 262 | Djibouti franc | **0** | RWF | 646 | Rwandan franc | **0** |
| DKK | 208 | Danish krone | 2 | SAR | 682 | Saudi riyal | 2 |
| DOP | 214 | Dominican peso | 2 | SBD | 090 | Solomon Islands dollar | 2 |
| DZD | 012 | Algerian dinar | 2 | SCR | 690 | Seychelles rupee | 2 |
| EGP | 818 | Egyptian pound | 2 | SDG | 938 | Sudanese pound | 2 |
| ERN | 232 | Eritrean nakfa | 2 | SEK | 752 | Swedish krona | 2 |
| ETB | 230 | Ethiopian birr | 2 | SGD | 702 | Singapore dollar | 2 |
| EUR | 978 | Euro | 2 | SHP | 654 | Saint Helena pound | 2 |
| FJD | 242 | Fiji dollar | 2 | SLE | 925 | Sierra Leonean leone | 2 |
| FKP | 238 | Falkland Islands pound | 2 | SOS | 706 | Somali shilling | 2 |
| GBP | 826 | Pound sterling | 2 | SRD | 968 | Surinamese dollar | 2 |
| GEL | 981 | Georgian lari | 2 | SSP | 728 | South Sudanese pound | 2 |
| GHS | 936 | Ghanaian cedi | 2 | STN | 930 | São Tomé dobra | 2 |
| GIP | 292 | Gibraltar pound | 2 | SVC | 222 | Salvadoran colón | 2 |
| GMD | 270 | Gambian dalasi | 2 | SYP | 760 | Syrian pound | 2 |
| GNF | 324 | Guinean franc | **0** | SZL | 748 | Eswatini lilangeni | 2 |
| GTQ | 320 | Guatemalan quetzal | 2 | THB | 764 | Thai baht | 2 |
| GYD | 328 | Guyana dollar | 2 | TJS | 972 | Tajik somoni | 2 |
| HKD | 344 | Hong Kong dollar | 2 | TMT | 934 | Turkmen manat | 2 |
| HNL | 340 | Honduran lempira | 2 | TND | 788 | Tunisian dinar | **3** |
| HTG | 332 | Haitian gourde | 2 | TOP | 776 | Tongan paʻanga | 2 |
| HUF | 348 | Hungarian forint | 2 | TRY | 949 | Turkish lira | 2 |
| IDR | 360 | Indonesian rupiah | 2 | TTD | 780 | Trinidad and Tobago dollar | 2 |
| ILS | 376 | Israeli shekel | 2 | TWD | 901 | Taiwan dollar | 2 |
| INR | 356 | Indian rupee | 2 | TZS | 834 | Tanzanian shilling | 2 |
| IQD | 368 | Iraqi dinar | **3** | UAH | 980 | Ukrainian hryvnia | 2 |
| IRR | 364 | Iranian rial | 2 | UGX | 800 | Ugandan shilling | **0** |
| ISK | 352 | Icelandic króna | **0** | USD | 840 | US dollar | 2 |
| JMD | 388 | Jamaican dollar | 2 | UYU | 858 | Uruguayan peso | 2 |
| JOD | 400 | Jordanian dinar | **3** | UZS | 860 | Uzbek som | 2 |
| JPY | 392 | Japanese yen | **0** | VED | 926 | Venezuelan bolívar, new code | 2 |
| KES | 404 | Kenyan shilling | 2 | VES | 928 | Venezuelan bolívar | 2 |
| KGS | 417 | Kyrgyz som | 2 | VND | 704 | Vietnamese dong | **0** |
| KHR | 116 | Cambodian riel | 2 | VUV | 548 | Vanuatu vatu | **0** |
| KMF | 174 | Comorian franc | **0** | WST | 882 | Samoan tala | 2 |
| KPW | 408 | North Korean won | 2 | XAF | 950 | CFA franc, Central Africa | **0** |
| KRW | 410 | South Korean won | **0** | XCD | 951 | East Caribbean dollar | 2 |
| KWD | 414 | Kuwaiti dinar | **3** | XCG | 532 | Caribbean guilder | 2 |
| KYD | 136 | Cayman Islands dollar | 2 | XOF | 952 | CFA franc, West Africa | **0** |
| KZT | 398 | Kazakh tenge | 2 | XPF | 953 | CFP franc | **0** |
| LAK | 418 | Lao kip | 2 | YER | 886 | Yemeni rial | 2 |
| LBP | 422 | Lebanese pound | 2 | ZAR | 710 | South African rand | 2 |
| LKR | 144 | Sri Lankan rupee | 2 | ZMW | 967 | Zambian kwacha | 2 |
| LRD | 430 | Liberian dollar | 2 | ZWG | 924 | Zimbabwe Gold | 2 |
| LSL | 426 | Lesotho loti | 2 | | | | |

### 2.1 Codes that aren't ordinary money

| Code | No. | Meaning | Decimals |
|---|---|---|---|
| CHE, CHW | 947, 948 | WIR euro and WIR franc, Switzerland | 2 |
| COU | 970 | *Unidad de Valor Real*, unit linked to inflation, Colombia | 2 |
| CLF | 990 | *Unidad de Fomento*, Chile | 4 |
| UYI, UYW | 940, 927 | Index units, Uruguay | 0, 4 |
| MXV, BOV, USN | 979, 984, 997 | Fund codes: Mexico, Bolivia, US dollar next day | 2 |
| XDR | 960 | Special drawing right of the IMF | – |
| XAD | 396 | Arab accounting dinar, since May 2025 | 2 |
| XUA | 965 | Unit of account of the African Development Bank | – |
| XSU | 994 | *Sucre*, regional clearing unit in Latin America | – |
| XAU, XAG, XPT, XPD | 959, 961, 962, 964 | Gold, silver, platinum, palladium, in ounces | – |
| XTS | 963 | For tests | – |
| XXX | 999 | No currency | – |

### 2.2 Replaced codes

Old data keeps the old code. Never rewrite history; convert with the fixed rate when you report.

| Old | No. | New | Since | Rate |
|---|---|---|---|---|
| BGN | 975 | EUR | 1 January 2026 | 1.95583 per euro |
| ANG | 532 | XCG, same number | 31 March 2025 | 1 to 1 |
| ZWL | 932 | ZWG | 2024 | Set by the central bank |
| HRK | 191 | EUR | 1 January 2023 | 7.53450 per euro |
| SLL | 694 | SLE | 2022, with a transition | 1,000 to 1 |
| VEF | 937 | VES | 2018 | 100,000 to 1 |
| STD, MRO | 678, 478 | STN, MRU | 2018 | 1,000 to 1; 10 to 1 |
| CUC | 931 | CUP | 2021 | 24 to 1 |

⚠️ ANG and XCG share the number 532. A program that translates numbers from card messages into letters needs the date, too.

### 2.3 Where providers and daily life differ from the standard

| Currency | ISO | In practice |
|---|---|---|
| ISK | 0 | Stripe and Adyen: send two decimals, 5 krónur = `500` |
| UGX | 0 | Stripe: send two decimals, always `00` |
| MGA | 2 | Stripe: none |
| CLP | 0 | Adyen: two |
| CVE, IDR | 2 | Adyen: none |
| HUF, TWD | 2 | Stripe: payouts only in whole units |
| COP | 2 | Prices in whole pesos. Some systems send pesos, others hundredths (G2.7) |
| CHF | 2 | Cash payments rounded to 0.05; electronic payments exact |
| MGA, MRU | 2 | One unit has five parts, not a hundred |

Adyen's column rests on an old copy of its page. Read the provider's page and send one test amount per currency.

## 3. Hours and cut-offs

Local time of the system. "Customer" is the last moment for customer payments at the operator, not at your bank.

### 3.1 Large-value systems

| System | Currency | Open | Customer | Between banks | Closed |
|---|---|---|---|---|---|
| **SIC**, RTGS service | CHF | From about 18:45 of the day before; at weekends from Sunday 18:00 | 17:00 (clearing stop 1) | 18:00 (stop 2); 18:15 only for loans of the SNB (stop 3) | About half an hour from 18:15; Saturday 12:00 to Sunday 18:00 |
| **euroSIC**, until the end of 2027 | EUR | – | 16:30 (stop 1) | 17:30 (stop 2); 18:15 (stop 3) | Own calendar: open on some Swiss holidays, such as Ascension |
| **T2** | EUR | New business day 18:45; settlement for other systems from 19:30; payments from 02:30 | 17:00 | 18:00 | Weekend window Saturday 02:30 to Monday 02:30; optional window 03:00 to 05:00 |
| **CUD** | COP | 7:00 | – | 20:00. Extension by 60-minute steps on request, for a fee | Nights, weekends, holidays |
| **Fedwire** | USD | 21:00 of the evening before | 18:45 | 19:00 | 19:00 to 21:00, weekends |
| **CHAPS** | GBP | 6:00 | 17:40 | 18:00 | Nights, weekends |

The SIC clearing day "Monday" starts on Friday evening, the others on the evening before. A payment entered at 20:00 on Tuesday belongs to Wednesday.

### 3.2 Batch systems

| System | Cycles | Remarks |
|---|---|---|
| **ACH Colombia**, transfers | 7:00, 9:00, 11:00, 12:30, 14:30, 16:00, 18:00 on business days | Seven cycles instead of five, press of November 2026. The banks' limits are earlier |
| **CENIT**, Colombia | Five cycles on business days. Open to close: 7:30–10:30, 11:00–13:00, 13:30–15:00, 15:30–17:15, 17:45–18:45 | Manual of February 2025, 3.1. Files count until just before the close. Output files arrive before the next cycle opens, for the last one until 19:15 |
| **Same Day ACH**, USA (Federal Reserve) | Files until 10:30, 14:45, 16:45; settlement 13:00, 17:00, 18:00 | Eastern Time (G6.4) |
| **Bacs**, United Kingdom | Input 7:00 to 22:30 on day 1, credit on day 3 | Three working days |
| **SEPA credit transfer** | Several per day, set by each clearing house | Payee's bank credited at the latest on the next business day |

### 3.3 Instant systems

All of them run every day at every hour. What sleeps is the refilling of liquidity:

| System | Money can be added |
|---|---|
| **Bre-B**, account in the MOL | By hand 7:00 to 20:00 on CUD days. Automatic levelling at 6:00 and 20:10 on CUD days; later if the CUD is extended, at most 23:30. Between them, up to nine refills set in advance (C3.6) |
| **SIC IP service** | While the RTGS service is open. The *Payment System Support Facility* of the SNB, open at any hour, is planned for the end of 2027 |
| **TIPS** | While T2 is open |
| **FedNow** | From the master account; liquidity transfers between participants |

## 4. Limits

### 4.1 Amount per payment

| System | Limit | Since, note |
|---|---|---|
| **Bre-B** | 1,000 UVB = **COP 12,110,000** in 2026 | New value every 1 January. Banks may set less for sending (C3.2) |
| **SIC IP service** | CHF 20,000; higher by agreement between two banks | SNB report 2024; no change found |
| **SEPA instant** (SCT Inst) | None in the scheme | 5 October 2025; before: EUR 100,000 |
| **FedNow**, **RTP** | USD 10,000,000 | November and February 2025 |
| **Same Day ACH** | USD 1,000,000 | USD 10,000,000 from 17 September 2027 |
| **Faster Payments**, United Kingdom | GBP 1,000,000 | February 2022 |
| **CHAPS** | None | |
| **Pix**, Brazil | No national maximum by day. From 20:00 to 6:00 BRL 1,000 to individuals by default | Customer can ask for a change; secondary sources |
| **UPI**, India | INR 100,000 per day between persons; up to INR 1,000,000 per day for verified merchant categories | September 2025 |
| **Swiss QR-bill** | 0.01 to 999,999,999.99 in CHF or EUR | Guideline 2.4 (R5) |

| Units for limits in Colombia | 2025 | 2026 | 2027 |
|---|---|---|---|
| UVB, *Unidad de Valor Básico* (finance ministry) | 11,552 | 12,110 | Not found on 23 December 2026. The value of 2026 was signed on 31 December 2025 |
| UVT, *Unidad de Valor Tributario* (tax authority) | – | 52,374 | 55,673, draft of November 2026 |

### 4.2 Time per payment

| System | Limit | Counted |
|---|---|---|
| Bre-B, target | 20 seconds, for at least 99.5% of the orders | From the payer's confirmation to the message to the payer (annex 5 of DSP-465, C3.7) |
| Bre-B, time-out | 45 seconds | From the payer's confirmation to the first confirmation of the settlement mechanism |
| Bre-B, key lookup | Target 5 seconds for 99.5%, time-out 10 seconds | From the payer's request to the answer of the directory |
| SIC IP service | 10 seconds "in principle", then cancelled | From entry to settlement |
| SEPA instant, law | 10 seconds | From receipt of the order to the payee |
| SEPA instant, scheme | Target 5 seconds; time-out 7 seconds at the payee's side; answer at the payer's bank within 9 seconds | From the time stamp of the payer's bank. After 10 seconds without an answer this bank must free the payer's money, although a late "yes" is still possible (G6.7, G15.2) |
| FedNow | 20 seconds, up to 5 of them for the receiving bank | From the time stamp of the message |

A time-out means *unknown*, not *failed* (G15.2).

### 4.3 Contactless without PIN

| Place | Per payment |
|---|---|
| Switzerland | Up to CHF 80 for Visa and Mastercard |
| EU | EUR 50 by law, plus EUR 150 in total or five payments |
| United Kingdom | No fixed amount since 19 March 2026 |

Details and sources: G10.3 §4.

## 5. Calendars

### 5.1 Rules

| System | Closed besides weekends | If the day falls on a weekend |
|---|---|---|
| **T2** | 1 January, Good Friday, Easter Monday, 1 May, 25 and 26 December | Nothing moves |
| **SIC** | In 2027: 1 and 2 January, Good Friday, Easter Monday, 1 May, Ascension, Whit Monday, 1 August, 25 and 26 December | Nothing moves. The operator publishes a list per year |
| **Fedwire** | Eleven federal holidays | Sunday: Monday closed. Saturday: Friday stays open |
| **CHAPS**, Bacs | Bank holidays of England and Wales | Next free weekday, called substitute day |
| **CUD**, ACH Colombia, CENIT | 19 national holidays | Six stay on their date; two in Holy Week; eleven are kept on a Monday |
| Bre-B, SIC IP, SEPA instant, FedNow, RTP, Pix, UPI | None | – |

SIC services settle on 24 and 31 December. The Swiss instant service has no closing day for customers, but its **clearing day** still moves: payments of 25 to 27 December 2026 belong to Monday, 28 December. SIX publishes the days as [open data](https://api.six-group.com/api/epcd/clearingday/v1/calendar.csv), about four months ahead, with the three clearing stops. Holidays of single cantons and towns close offices, not SIC (S8.2).

### 5.2 Weekdays on which at least one system is closed, 2027

| Date | T2 | SIC | Fedwire | CHAPS, England |
|---|---|---|---|---|
| Fri 1 January, New Year | **closed** | **closed** | **closed** | **closed** |
| Mon 18 January, Martin Luther King | open | open | **closed** | open |
| Mon 15 February, Presidents | open | open | **closed** | open |
| Fri 26 March, Good Friday | **closed** | **closed** | open | **closed** |
| Mon 29 March, Easter Monday | **closed** | **closed** | open | **closed** |
| Mon 3 May, Early May | open | open | open | **closed** |
| Thu 6 May, Ascension | open | **closed** | open | open |
| Mon 17 May, Whit Monday | open | **closed** | open | open |
| Mon 31 May, Memorial | open | open | **closed** | **closed** |
| Mon 5 July, Independence | open | open | **closed** | open |
| Mon 30 August, Summer | open | open | open | **closed** |
| Mon 6 September, Labor | open | open | **closed** | open |
| Mon 11 October, Columbus | open | open | **closed** | open |
| Thu 11 November, Veterans | open | open | **closed** | open |
| Thu 25 November, Thanksgiving | open | open | **closed** | open |
| Mon 27 December, Christmas | open | open | open | **closed** |
| Tue 28 December, Boxing Day | open | open | open | **closed** |

### 5.3 2028

| System | Weekdays closed in 2028 |
|---|---|
| T2 | 14 Apr, 17 Apr, 1 May, 25 Dec, 26 Dec |
| Fedwire | 17 Jan, 21 Feb, 29 May, 19 Jun, 4 Jul, 4 Sep, 9 Oct, 23 Nov, 25 Dec |
| CHAPS, England | 3 Jan, 14 Apr, 17 Apr, 1 May, 29 May, 28 Aug, 25 Dec, 26 Dec |

SIC: only 1 and 2 January 2028, a weekend, were in the schedule seen. Take the rest from the operator's next list.

### 5.4 Colombia

"Moved" means: kept on the next Monday, unless the day itself is a Monday (Law 51 of 1983). **New:** Law 2578 of 1 June 2026 added 9 July, so every calendar made before June 2026 is wrong. "Easter + 43" counts days after Easter Sunday.

| Holiday | Rule | 2026 | 2027 | 2028 |
|---|---|---|---|---|
| Año Nuevo | 1 January | Thu 1 Jan | Fri 1 Jan | Sat 1 Jan |
| Reyes | 6 January, moved | Mon 12 Jan | Mon 11 Jan | Mon 10 Jan |
| San José | 19 March, moved | Mon 23 Mar | Mon 22 Mar | Mon 20 Mar |
| Jueves Santo | Easter − 3 | Thu 2 Apr | Thu 25 Mar | Thu 13 Apr |
| Viernes Santo | Easter − 2 | Fri 3 Apr | Fri 26 Mar | Fri 14 Apr |
| Trabajo | 1 May | Fri 1 May | Sat 1 May | Mon 1 May |
| Ascensión | Easter + 43 | Mon 18 May | Mon 10 May | Mon 29 May |
| Corpus Christi | Easter + 64 | Mon 8 Jun | Mon 31 May | Mon 19 Jun |
| Sagrado Corazón | Easter + 71 | Mon 15 Jun | Mon 7 Jun | Mon 26 Jun |
| San Pedro y San Pablo | 29 June, moved | Mon 29 Jun | Mon 5 Jul | Mon 3 Jul |
| Chiquinquirá | 9 July, moved; new in 2026 | Mon 13 Jul | Mon 12 Jul | Mon 10 Jul |
| Independencia | 20 July | Mon 20 Jul | Tue 20 Jul | Thu 20 Jul |
| Boyacá | 7 August | Fri 7 Aug | Sat 7 Aug | Mon 7 Aug |
| Asunción | 15 August, moved | Mon 17 Aug | Mon 16 Aug | Mon 21 Aug |
| Raza | 12 October, moved | Mon 12 Oct | Mon 18 Oct | Mon 16 Oct |
| Todos los Santos | 1 November, moved | Mon 2 Nov | Mon 1 Nov | Mon 6 Nov |
| Cartagena | 11 November, moved | Mon 16 Nov | Mon 15 Nov | Mon 13 Nov |
| Inmaculada | 8 December | Tue 8 Dec | Wed 8 Dec | Fri 8 Dec |
| Navidad | 25 December | Fri 25 Dec | Sat 25 Dec | Mon 25 Dec |

If two holidays fall on the same Monday, there is one closing day less.

### 5.5 Clocks in 2027

What the clocks show at 12:00 UTC:

| From | Zürich | London | New York | Bogotá | São Paulo | Mumbai |
|---|---|---|---|---|---|---|
| 1 January | 13:00 | 12:00 | 07:00 | 07:00 | 09:00 | 17:30 |
| 14 March | 13:00 | 12:00 | **08:00** | 07:00 | 09:00 | 17:30 |
| 28 March | **14:00** | **13:00** | 08:00 | 07:00 | 09:00 | 17:30 |
| 31 October | **13:00** | **12:00** | 08:00 | 07:00 | 09:00 | 17:30 |
| 7 November | 13:00 | 12:00 | **07:00** | 07:00 | 09:00 | 17:30 |

Bogotá is six hours behind Zürich in winter and seven in summer. The customer cut-off of SIC at 17:00 is 11:00 or 10:00 in Bogotá.

## 6. Conventions for dates and interest

| Convention | Rule |
|---|---|
| T + n | n business days after the trade or sale; ask which calendar |
| Following, preceding, modified following | G15.5 §4 |
| Foreign exchange, spot | Usually T + 2, on days when both currencies' systems are open |
| Securities | USA T + 1 since 28 May 2024; EU, United Kingdom and Switzerland plan T + 1 for 11 October 2027 |
| ACT/360 | Real days, year of 360: money market in CHF, EUR, USD |
| ACT/365 | Real days, year of 365: money market in GBP |
| 30/360 | Each month 30 days: many bonds and Swiss savings products. Read the contract |

## 7. Announced changes

| Date | Change |
|---|---|
| End of 2026 | All banks in the SIC system that serve customers must be able to receive instant payments |
| 1 January each year | New UVB, new limit of Bre-B |
| September 2027 | CHAPS opens at 1:30 instead of 6:00, to be confirmed |
| 17 September 2027 | Same Day ACH up to USD 10 million |
| 11 October 2027 | T + 1 for securities in Europe, planned |
| November 2027 | Swiss QR-bill guideline 2.3 ends |
| End of 2027 | SNB facility for liquidity at any hour |
| 31 December 2027 | Last day of euroSIC, the Swiss clearing in euros |
| By mid-2028 | T2: short settlement window on most weekends |
| Not before 2028 | Fedwire opens on Sundays and weekday holidays |
| 29 September 2028 | Last processing of the Swiss direct debits LSV+ and BDD in CHF |

## 8. Code

Python 3.10 or newer, with the time-zone database of the system. Save as `operating_data.py`.

```python
"""Currencies, business calendars, cut-offs. Data of December 2026: replace it with your own versions."""
from collections.abc import Callable
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

# --- currencies --------------------------------------------------------------------------------------

NUMBER = {item[:3]: item[3:] for item in """
AED784 AFN971 ALL008 AMD051 AOA973 ARS032 AUD036 AWG533 AZN944 BAM977 BBD052 BDT050 BHD048
BIF108 BMD060 BND096 BOB068 BRL986 BSD044 BTN064 BWP072 BYN933 BZD084 CAD124 CDF976 CHF756
CLP152 CNY156 COP170 CRC188 CUP192 CVE132 CZK203 DJF262 DKK208 DOP214 DZD012 EGP818 ERN232
ETB230 EUR978 FJD242 FKP238 GBP826 GEL981 GHS936 GIP292 GMD270 GNF324 GTQ320 GYD328 HKD344
HNL340 HTG332 HUF348 IDR360 ILS376 INR356 IQD368 IRR364 ISK352 JMD388 JOD400 JPY392 KES404
KGS417 KHR116 KMF174 KPW408 KRW410 KWD414 KYD136 KZT398 LAK418 LBP422 LKR144 LRD430 LSL426
LYD434 MAD504 MDL498 MGA969 MKD807 MMK104 MNT496 MOP446 MRU929 MUR480 MVR462 MWK454 MXN484
MYR458 MZN943 NAD516 NGN566 NIO558 NOK578 NPR524 NZD554 OMR512 PAB590 PEN604 PGK598 PHP608
PKR586 PLN985 PYG600 QAR634 RON946 RSD941 RUB643 RWF646 SAR682 SBD090 SCR690 SDG938 SEK752
SGD702 SHP654 SLE925 SOS706 SRD968 SSP728 STN930 SVC222 SYP760 SZL748 THB764 TJS972 TMT934
TND788 TOP776 TRY949 TTD780 TWD901 TZS834 UAH980 UGX800 USD840 UYU858 UZS860 VED926 VES928
VND704 VUV548 WST882 XAF950 XCD951 XCG532 XOF952 XPF953 YER886 ZAR710 ZMW967 ZWG924""".split()}
CODE = {number: code for code, number in NUMBER.items()}
OTHER_DECIMALS = {
    **dict.fromkeys("BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF".split(), 0),
    **dict.fromkeys("BHD IQD JOD KWD LYD OMR TND".split(), 3),
}


def decimals(code: str) -> int:
    if code not in NUMBER:
        raise ValueError(f"unknown currency {code!r}")          # never fall back to 2
    return OTHER_DECIMALS.get(code, 2)


def to_minor(amount: str, code: str) -> int:
    """'12.34' -> 1234. Refuses more decimals than the currency has; doesn't round."""
    scaled = Decimal(amount).scaleb(decimals(code))
    if scaled != scaled.to_integral_value():
        raise ValueError(f"{amount} {code}: more than {decimals(code)} decimals")
    return int(scaled)


def from_minor(units: int, code: str) -> str:
    return f"{Decimal(units).scaleb(-decimals(code)):.{decimals(code)}f}"


# --- holidays ----------------------------------------------------------------------------------------

DAY = timedelta(days=1)


def easter(year: int) -> date:
    a, b, c = year % 19, year // 100, year % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    k = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (a + 11 * h + 22 * k) // 451
    return date(year, (h + k - 7 * m + 114) // 31, (h + k - 7 * m + 114) % 31 + 1)


def monday(day: date) -> date:
    """The day itself if it is a Monday, otherwise the next Monday."""
    return day + DAY * (-day.weekday() % 7)


def nth_monday(year: int, month: int, n: int) -> date:
    return monday(date(year, month, 1)) + 7 * (n - 1) * DAY


def last_monday(year: int, month: int) -> date:
    """For months with 31 days."""
    return monday(date(year, month, 25))


def colombia(year: int) -> dict[date, str]:
    sunday = easter(year)
    days = {date(year, m, d): name for m, d, name in (
        (1, 1, "Año Nuevo"), (5, 1, "Trabajo"), (7, 20, "Independencia"), (8, 7, "Boyacá"),
        (12, 8, "Inmaculada"), (12, 25, "Navidad"))}
    days |= {sunday - 3 * DAY: "Jueves Santo", sunday - 2 * DAY: "Viernes Santo",
             sunday + 43 * DAY: "Ascensión", sunday + 64 * DAY: "Corpus Christi"}
    moved = [(date(year, m, d), name) for m, d, name in (
        (1, 6, "Reyes"), (3, 19, "San José"), (6, 29, "San Pedro y San Pablo"), (8, 15, "Asunción"),
        (10, 12, "Raza"), (11, 1, "Todos los Santos"), (11, 11, "Cartagena"))]
    moved.append((sunday + 71 * DAY, "Sagrado Corazón"))
    if year >= 2026:
        moved.append((date(year, 7, 9), "Chiquinquirá"))        # Law 2578 of 2026
    for day, name in moved:
        rest = monday(day)
        days[rest] = f"{days[rest]}, {name}" if rest in days else name
    return dict(sorted(days.items()))


def t2(year: int) -> dict[date, str]:
    sunday = easter(year)
    return {date(year, 1, 1): "New Year", sunday - 2 * DAY: "Good Friday", sunday + DAY: "Easter Monday",
            date(year, 5, 1): "Labour Day", date(year, 12, 25): "Christmas",
            date(year, 12, 26): "26 December"}


def fed(year: int) -> dict[date, str]:
    days = {nth_monday(year, 1, 3): "Martin Luther King", nth_monday(year, 2, 3): "Presidents",
            last_monday(year, 5): "Memorial", nth_monday(year, 9, 1): "Labor",
            nth_monday(year, 10, 2): "Columbus",
            monday(date(year, 11, 19)) + 3 * DAY: "Thanksgiving"}
    for m, d, name in ((1, 1, "New Year"), (6, 19, "Juneteenth"), (7, 4, "Independence"),
                       (11, 11, "Veterans"), (12, 25, "Christmas")):
        day = date(year, m, d)                                  # Sunday: closed on Monday.
        days[day + DAY if day.weekday() == 6 else day] = name   # Saturday: the Friday stays open
    return dict(sorted(days.items()))


def england(year: int) -> dict[date, str]:
    sunday = easter(year)
    days = {sunday - 2 * DAY: "Good Friday", sunday + DAY: "Easter Monday",
            nth_monday(year, 5, 1): "Early May", last_monday(year, 5): "Spring",
            last_monday(year, 8): "Summer"}
    for m, d, name in ((1, 1, "New Year"), (12, 25, "Christmas"), (12, 26, "Boxing Day")):
        day = date(year, m, d)
        while day.weekday() >= 5 or day in days:                # substitute day
            day += DAY
        days[day] = name
    return dict(sorted(days.items()))


SIC = {2027: {date(2027, m, d): name for m, d, name in (        # published by the operator
    (1, 1, "New Year"), (1, 2, "Berchtold"), (3, 26, "Good Friday"), (3, 29, "Easter Monday"),
    (5, 1, "Labour Day"), (5, 6, "Ascension"), (5, 17, "Whit Monday"), (8, 1, "National Day"),
    (12, 25, "Christmas"), (12, 26, "St Stephen"))}}


def sic(year: int) -> dict[date, str]:
    if year not in SIC:
        raise LookupError(f"no SIC calendar loaded for {year}")
    return SIC[year]


Calendar = Callable[[int], dict[date, str]]


def is_open(day: date, *calendars: Calendar) -> bool:
    """A business day in every one of the calendars."""
    return day.weekday() < 5 and all(day not in calendar(day.year) for calendar in calendars)


def add_days(day: date, n: int, *calendars: Calendar) -> date:
    """The n-th business day after the first business day on or after `day`."""
    while not is_open(day, *calendars):
        day += DAY
    for _ in range(n):
        day += DAY
        while not is_open(day, *calendars):
            day += DAY
    return day


# --- cut-offs and limits -----------------------------------------------------------------------------

CUT_OFF: dict[str, tuple[time, str, Calendar]] = {              # end of customer payments
    "SIC": (time(17, 0), "Europe/Zurich", sic),
    "T2": (time(17, 0), "Europe/Berlin", t2),
    "CHAPS": (time(17, 40), "Europe/London", england),
    "Fedwire": (time(18, 45), "America/New_York", fed),
    "CUD": (time(20, 0), "America/Bogota", colombia),
}


def execution_date(system: str, ordered_at: datetime) -> date:
    end, zone, calendar = CUT_OFF[system]
    if ordered_at.tzinfo is None:
        raise ValueError("a moment needs a time zone")
    local = ordered_at.astimezone(ZoneInfo(zone))
    return add_days(local.date() + (local.time() >= end) * DAY, 0, calendar)


UVB = {2025: 11_552, 2026: 12_110}                              # pesos per unit


def breb_limit(ordered_at: datetime) -> int:
    """Highest amount of one Bre-B order in pesos: 1,000 UVB of the year in Bogotá."""
    year = ordered_at.astimezone(ZoneInfo("America/Bogota")).year
    if year not in UVB:
        raise LookupError(f"no UVB loaded for {year}")
    return 1_000 * UVB[year]
```

## 9. Test

```python
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from operating_data import (CODE, NUMBER, add_days, breb_limit, colombia, decimals, england,
                            execution_date, fed, from_minor, is_open, sic, t2, to_minor)

assert len(CODE) == len(NUMBER) and all(len(n) == 3 for n in CODE)
print(len(NUMBER), "currencies,", {d: sum(decimals(c) == d for c in NUMBER) for d in (0, 2, 3)})
for text, code in [("12.34", "CHF"), ("23500", "COP"), ("1234", "JPY"), ("1.234", "KWD"),
                   ("12.345", "CHF"), ("1.5", "JPY"), ("1", "BGN")]:
    try:
        units = to_minor(text, code)
        print(f"{text} {code} = {units} minor units = {from_minor(units, code)}")
    except ValueError as error:
        print("refused:", error)

PUBLISHED_2027 = ("01-01 01-11 03-22 03-25 03-26 05-01 05-10 05-31 06-07 07-05 07-12 07-20 08-07 08-16 "
                  "10-18 11-01 11-15 12-08 12-25")
assert [f"{d:%m-%d}" for d in colombia(2027)] == PUBLISHED_2027.split()
for name, calendars in {"SIC": [sic], "T2": [t2], "Fed": [fed], "England": [england],
                        "Colombia": [colombia],
                        "SIC and T2": [sic, t2], "Fed and Colombia": [fed, colombia],
                        "all five": [sic, t2, fed, england, colombia]}.items():
    days = [date(2027, 1, 1) + timedelta(days=i) for i in range(365)]
    print(f"{name:17}{sum(is_open(d, *calendars) for d in days)} business days in 2027")
print("CHF/EUR traded on Tue 4 May 2027, two days later:", add_days(date(2027, 5, 4), 2, sic, t2))

for system, moment in [("SIC", "2027-05-05T14:59:59+00:00"), ("SIC", "2027-05-05T15:00:00+00:00"),
                       ("SIC", "2027-01-20T15:30:00+00:00"), ("T2", "2027-05-05T15:00:00+00:00"),
                       ("CUD", "2027-07-10T00:59:00+00:00"), ("CUD", "2027-07-10T01:00:00+00:00"),
                       ("Fedwire", "2027-07-02T22:45:00+00:00"), ("SIC", "2026-12-23T09:00:00+00:00")]:
    try:
        print(f"{system:8}{moment}  {execution_date(system, datetime.fromisoformat(moment)):%a %d %b %Y}")
    except LookupError as error:
        print(f"{system:8}{moment}  {error}")
for moment in ("2027-01-01T04:59:59+00:00", "2027-01-01T05:00:00+00:00"):
    try:
        print("Bre-B   ", moment, f"{breb_limit(datetime.fromisoformat(moment)):,}")
    except LookupError as error:
        print("Bre-B   ", moment, error)

ZONES = ["Europe/Zurich", "Europe/London", "America/New_York", "America/Bogota",
         "America/Sao_Paulo", "Asia/Kolkata"]
before = None
for i in range(365):
    noon = datetime(2027, 1, 1, 12, tzinfo=timezone.utc) + timedelta(days=i)
    now = [f"{noon.astimezone(ZoneInfo(z)):%H:%M}" for z in ZONES]
    if now != before:
        print(f"from {noon:%d %b}: 12:00 UTC =", " | ".join(now))
    before = now
```

Output:

```text
155 currencies, {0: 16, 2: 132, 3: 7}
12.34 CHF = 1234 minor units = 12.34
23500 COP = 2350000 minor units = 23500.00
1234 JPY = 1234 minor units = 1234
1.234 KWD = 1234 minor units = 1.234
refused: 12.345 CHF: more than 2 decimals
refused: 1.5 JPY: more than 0 decimals
refused: unknown currency 'BGN'
SIC              256 business days in 2027
T2               258 business days in 2027
Fed              252 business days in 2027
England          253 business days in 2027
Colombia         245 business days in 2027
SIC and T2       256 business days in 2027
Fed and Colombia 239 business days in 2027
all five         232 business days in 2027
CHF/EUR traded on Tue 4 May 2027, two days later: 2027-05-07
SIC     2027-05-05T14:59:59+00:00  Wed 05 May 2027
SIC     2027-05-05T15:00:00+00:00  Fri 07 May 2027
SIC     2027-01-20T15:30:00+00:00  Wed 20 Jan 2027
T2      2027-05-05T15:00:00+00:00  Thu 06 May 2027
CUD     2027-07-10T00:59:00+00:00  Fri 09 Jul 2027
CUD     2027-07-10T01:00:00+00:00  Tue 13 Jul 2027
Fedwire 2027-07-02T22:45:00+00:00  Tue 06 Jul 2027
SIC     2026-12-23T09:00:00+00:00  no SIC calendar loaded for 2026
Bre-B    2027-01-01T04:59:59+00:00 12,110,000
Bre-B    2027-01-01T05:00:00+00:00 no UVB loaded for 2027
from 01 Jan: 12:00 UTC = 13:00 | 12:00 | 07:00 | 07:00 | 09:00 | 17:30
from 14 Mar: 12:00 UTC = 13:00 | 12:00 | 08:00 | 07:00 | 09:00 | 17:30
from 28 Mar: 12:00 UTC = 14:00 | 13:00 | 08:00 | 07:00 | 09:00 | 17:30
from 31 Oct: 12:00 UTC = 13:00 | 12:00 | 08:00 | 07:00 | 09:00 | 17:30
from 07 Nov: 12:00 UTC = 13:00 | 12:00 | 07:00 | 07:00 | 09:00 | 17:30
```

| Line | Shows |
|---|---|
| CHF/EUR traded on 4 May 2027 | Thursday, 6 May is open for euros and closed for francs, so the second day is Friday |
| SIC at 14:59:59 and 15:00:00 UTC in May | The cut-off is exact, and the next day is a holiday |
| SIC at 15:30 UTC in January | In winter the same cut-off is 16:00 UTC |
| CUD on 10 July, 01:00 UTC | In Bogotá it is Friday, 20:00. Monday is the new holiday, so Tuesday |
| SIC in 2026, Bre-B in 2027 | Data not loaded: the program stops |

## Sources

- **Currencies**: [SIX, ISO 4217 list one](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml), published on 17 September 2026, read directly from Afghanistan to Vanuatu: codes, numbers and decimals in section 2 agree. The end of the file (Venezuela to Zimbabwe, metals, test codes) wasn't in the copy read; those rows were compared with an older machine-readable copy and with [an open-source library](https://github.com/alcohol/iso4217/pull/56). [Amendment 180](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl-currency-iso-amendment-180.pdf) (BGN), read for G19.4; [amendment 179](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/amendments/dl-currency-iso-amendment-179.pdf) (XAD), search summary. The dates and rates in 2.2 other than BGN are general knowledge.
- **Providers**: [Stripe, currencies](https://docs.stripe.com/currencies) and [Adyen, currency codes](https://docs.adyen.com/development-resources/currency-codes). Search summaries.
- **SIC**: [SNB, disclosure report 2024](https://www.snb.ch/public/asset/en/www-snb-ch/publications/sicsystem-disclosure/sicsystem-disclosure-all/sicsystem_disclosure_2024/publications0_en/sicsystem_disclosure_2024.en.pdf): hours, clearing stops, limit, time, planned facility. Read directly. The opening "about 18:45" follows from its half hour after 18:15. [SIX, calendar of clearing days as open data](https://api.six-group.com/api/epcd/clearingday/v1/calendar.csv), read directly: the days from 23 December 2026 to early May 2027 and the stops of SIC and euroSIC. [SIX, clearing days 2027](https://www.six-group.com/dam/download/banking-services/interbank-clearing/en/payment_services/sic/banking-holidays.pdf), [end of euroSIC](https://www.six-group.com/en/products-services/banking-services/interbank-clearing/eurosic/info-hub-discontinuation-eurosic.html), [end of LSV+ and BDD](https://www.six-group.com/en/products-services/banking-services/billing-and-payments/direct-debits/lsv-decommissioning.html): search summaries. [SIX, instant payments](https://www.six-group.com/en/products-services/banking-services/billing-and-payments/instant-payments.html): end of 2026. Read directly.
- **SEPA instant**: [EPC, SCT Inst rulebook 2025, version 1.2](https://www.europeanpaymentscouncil.eu/sites/default/files/kb/file/2026-09/EPC004-16%202025%20SCT%20Instant%20Rulebook%20v1.2.pdf), chapter 4, relevant steps read directly.
- **T2**: [ECB, consultation on operating hours, June 2025](https://www.ecb.europa.eu/press/payments-news/ecb.pubconpm202506.en.pdf), [functional specifications R2026.NOV](https://www.ecb.europa.eu/paym/target/t2/prouse/shared/pdf/T2-User-Detailed-Functional-Specifications-R2026.NOV-Real-time-Gross-Settlement-System-RTGS.pdf), [weekend window, May 2026](https://www.ecb.europa.eu/press/intro/news/html/ecb.mipnews260528.en.html). Search summaries. Closing days: G15.5.
- **Colombia**: [Banco de la República, DSP-158 (CUD)](https://www.banrep.gov.co/sites/default/files/reglamentacion/dsp_158.pdf) and [CUD hours](https://www.banrep.gov.co/es/sistemas-pago/cud/tarifas-horario-operacion): search summaries. [DSP-471 of 24 November 2026 (MOL)](https://d1b4gd4m8561gs.cloudfront.net/sites/default/files/reglamentacion/archivos/compendio-dsp-471.pdf) and [DSP-465](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-29-2026.pdf): read directly; the time-outs from [annex 5 of DSP-465](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/junta-directiva-boletin-8-2026.pdf), version of 5 March 2026, read directly. [CENIT manual](https://www.banrep.gov.co/sites/default/files/reglamentacion/archivos/manual_dsp_cenit.pdf), section 3.1, read directly. [Press on ACH Colombia's cycles](https://gerenciaynegocios.com/ach-colombia-amplia-la-operacion-de-las-transferencias-de-altos-montos-ahora-seran-siete-ciclos-al-dia/): search summary. [UVB of 2026, Resolution 3488](https://cijuf.org.co/node/28793), read directly. [UVB still open in November 2026, ICFES](https://www.icfes.gov.co/wp-content/uploads/2026/12/231126__Resolucion_Tarifas_Icfes_2027_261123_193025.pdf) and [draft of the UVT 2027](https://actualicese.com/la-dian-propone-fijar-la-uvt-de-2027-en-55-673-un-incremento-del-630-frente-a-2026/): search summaries; the UVT of 2026 is general knowledge and fits the 6.30% in that article.
- **Holiday of 9 July**: [Ministerio del Interior](https://www.mininterior.gov.co/noticias/gobierno-sanciona-ley-que-convierte-el-9-de-julio-en-nuevo-festivo-nacional/) and [Rama Judicial, Law 2578 of 2026](https://sidn.ramajudicial.gov.co/SIDN/DOCTRINA/TEXTOS_COMPLETOS/infografias/Leyes/2026/Ley_2578_2026.html). Search summaries. The press mentions a case before the constitutional court; no decision was found.
- **USA**: [Federal Reserve, Fedwire hours](https://www.frbservices.org/resources/financial-services/wires/fedwire-funds-service-national-settlement-service-operating-hours/), search summary; limits of FedNow, RTP and Same Day ACH: G6.4 and G6.8. **United Kingdom**: [Bank of England, CHAPS](https://www.bankofengland.co.uk/payments/chaps), [earlier opening](https://www.bankofengland.co.uk/paper/2026/ps/extending-rtgs-and-chaps-settlement-hours-early-morning-extension), [working paper with the Faster Payments limit](https://www.bankofengland.co.uk/-/media/boe/files/working-paper/2026/substitution-between-rtgs-and-instant-payment-schemes.pdf). Search summaries.
- **India**: [Press Information Bureau](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2310586&reg=48&lang=1), search summary. **Brazil**: secondary sources only.
- The rules for holidays in the USA and England, the conventions in section 6 and the time of refills in TIPS and FedNow are general knowledge. The list for Colombia 2027 agrees with [a published calendar](https://canaltrece.com.co/noticias/festivos-colombia/).

Checked on 22 and 23 December 2026.
