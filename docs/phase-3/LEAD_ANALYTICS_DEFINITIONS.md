# VYONEX – Lead Analytics Definitions

## 1. Integer Financial Storage

All monetary CRM values (`estimatedDealValuePaise`, `actualConvertedValuePaise`, `estimatedPipelineValuePaise`, `convertedDealValuePaise`, `averageConvertedDealPaise`) are stored and aggregated strictly in **integer paise (INR × 100)**. No floating-point currency accumulation is performed in backend aggregations.

## 2. Metrics Definitions (`LeadAnalyticsOverviewResponse`)

- **Total Leads:** Count of leads matching the business and time period (`7d`, `30d`, `90d`, `all`).
- **Stage Breakdown:** `newLeads`, `contactedLeads`, `qualifiedLeads`, `proposalsSent`, `convertedLeads`, `lostLeads`, `spamOrArchivedLeads`.
- **Conversion Rate (%):**  
  `eligibleTotal = max(0, totalLeads - spamLeads)`  
  `conversionRatePercent = round((convertedLeads / eligibleTotal) * 100, 2)`
- **Estimated Open Pipeline Value:** Sum of `estimatedDealValuePaise` for active open stages (`NEW`, `CONTACTED`, `QUALIFIED`, `PROPOSAL_SENT`, `ON_HOLD`).
- **Converted Deal Value:** Sum of `actualConvertedValuePaise` ONLY for leads with `status === 'CONVERTED'`.
- **Average Won Deal:** `round(convertedDealValuePaise / convertedLeads)` when `convertedLeads > 0`.
- **Overdue Follow-Ups:** Count of incomplete active leads where `nextFollowUpAt <= now` and status is not in `['CONVERTED', 'LOST', 'SPAM', 'ARCHIVED']`.
- **Breakdowns:** Grouped by `bySource` (all 8 `LEAD_SOURCES`), `byProductOrService` (top 12), `byLocation` (top 15 Indian states/UTs), and `byPeriod` (daily UTC buckets up to 90 days).

## 3. Super Admin Platform Analytics (`AdminLeadAnalyticsSummary`)

Aggregates platform-wide lead volume, converted count, overall conversion percentage, spam-flagged leads, open spam reports, active businesses receiving leads, and distributions across sources, statuses, categories, and Indian states without exposing customer PII.
