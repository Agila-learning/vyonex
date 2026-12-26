# VYONEX – CENTRAL BUSINESS CATEGORY STRUCTURE

**Version:** 1.0 (Phase 1 Foundation)  
**Source of Truth:** `businessCategories` MongoDB collection ([businessCategory.model.ts](file:///c:/VYONEX/apps/backend/src/modules/platform/models/businessCategory.model.ts)) seeded idempotently from `DEFAULT_BUSINESS_CATEGORIES` ([phase1India.ts](file:///c:/VYONEX/packages/shared-types/src/phase1India.ts)).

---

## 1. Management Capabilities

- **Public / User Read:** `GET /api/v1/platform/business-categories?q=` returns active categories sorted by `sortOrder` (supports keyword search across category name, description, and subcategories).
- **Super Admin Management:**
  - `GET /api/v1/admin/platform/business-categories` (includes disabled categories)
  - `POST /api/v1/admin/platform/business-categories` (create category with auto-generated unique slug)
  - `PATCH /api/v1/admin/platform/business-categories/:categoryId` (edit name, description, icon, subcategories, enable/disable)
  - `PATCH /api/v1/admin/platform/business-categories/reorder` (persist custom `sortOrder`)
- Accessible in both **Super Admin Web** (`/platform-setup`) and **Super Admin Mobile** (`Platform` tab).

---

## 2. Initial 15 Seeded Indian Business Categories

| # | Slug | Category Name | Seeded Subcategories |
| --- | --- | --- | --- |
| 1 | `information-technology` | Information Technology | Cloud Infrastructure, Cybersecurity, IT Consulting, Enterprise Networking, Managed IT Services |
| 2 | `software-development` | Software Development | Web Applications, Mobile Apps, SaaS Products, AI & Data Science, ERP & CRM Integration |
| 3 | `education-and-training` | Education and Training | EdTech Platforms, Skill Development, Corporate Training, Competitive Exam Coaching, Vocational Institutes |
| 4 | `healthcare` | Healthcare | Clinics & Hospitals, HealthTech & Telemedicine, Diagnostics, Pharmaceuticals, Wellness & Ayurveda |
| 5 | `manufacturing` | Manufacturing | Precision Engineering, Textiles & Apparel, Auto Components, Electronics Assembly, Packaging & Plastics |
| 6 | `retail-and-wholesale` | Retail and Wholesale | B2B Wholesale Distribution, D2C Brands, Kirana & FMCG Supply, E-Commerce Sellers, Jewellery & Lifestyle |
| 7 | `agriculture` | Agriculture | AgriTech Solutions, Organic Farming, Dairy & Poultry, Food Processing, Farm Equipment & Inputs |
| 8 | `food-and-hospitality` | Food and Hospitality | Cloud Kitchens, Packaged Foods & Beverages, Catering Services, Hotels & Resorts, Cafes & Restaurants |
| 9 | `construction-and-real-estate` | Construction and Real Estate | Commercial Real Estate, Residential Builders, Architecture & Interiors, Civil Contracting, Building Materials |
| 10 | `finance-and-professional-services` | Finance and Professional Services | Chartered Accountancy, GST & Tax Advisory, Legal Services, FinTech & Lending, Wealth & Insurance |
| 11 | `digital-marketing` | Digital Marketing | Performance Marketing, SEO & Content Marketing, Social Media Management, Influencer Campaigns, Branding & PR |
| 12 | `logistics-and-transportation` | Logistics and Transportation | Freight & Fleet Operations, Warehousing & Cold Chain, Last-Mile Delivery, Supply Chain Tech, Export-Import Customs |
| 13 | `consulting` | Consulting | Strategy Consulting, HR & Talent Advisory, Operations & Lean, Export & Trade Advisory, Sustainability & ESG |
| 14 | `startups-and-innovation` | Startups and Innovation | DeepTech Startups, SaaS Founders, Hardware Prototypes, CleanTech & EV, Incubators & Accelerators |
| 15 | `other-businesses` | Other Businesses | Local Services, Artisan & Handicrafts, Event Management, Security & Facility Services, Miscellaneous Trades |

---

## 3. Supported Business Profile Types (`BUSINESS_PROFILE_TYPES`)

Every account profile selects how it presents in India-focused discovery alongside its category:
- `INDIVIDUAL_PROFESSIONAL` — Individual Professional
- `BUSINESS_OWNER` — Business Owner
- `COMPANY` — Company / Enterprise
- `STARTUP` — Startup / Founder
- `FREELANCER` — Freelancer / Independent Consultant
- `SERVICE_PROVIDER` — Service Provider
