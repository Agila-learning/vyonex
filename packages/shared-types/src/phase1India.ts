export const PLATFORM_MARKET_DEFAULTS = {
  country: 'India',
  callingCode: '+91',
  currency: 'INR',
  currencySymbol: '₹',
  supportedCountries: ['India'] as const,
} as const;

export const BUSINESS_PROFILE_TYPES = [
  'INDIVIDUAL_PROFESSIONAL',
  'BUSINESS_OWNER',
  'COMPANY',
  'STARTUP',
  'FREELANCER',
  'SERVICE_PROVIDER',
] as const;

export type BusinessProfileType = (typeof BUSINESS_PROFILE_TYPES)[number];

export const BUSINESS_PROFILE_TYPE_LABELS: Record<BusinessProfileType, string> = {
  INDIVIDUAL_PROFESSIONAL: 'Individual Professional',
  BUSINESS_OWNER: 'Business Owner',
  COMPANY: 'Company',
  STARTUP: 'Startup',
  FREELANCER: 'Freelancer',
  SERVICE_PROVIDER: 'Service Provider',
};

export const BUSINESS_VERIFICATION_STATUSES = [
  'UNVERIFIED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
] as const;

export type BusinessVerificationStatus = (typeof BUSINESS_VERIFICATION_STATUSES)[number];

export const INDIA_ELIGIBILITY_STATUSES = [
  'ELIGIBLE',
  'REVIEW_REQUIRED',
  'INELIGIBLE',
] as const;

export type IndiaEligibilityStatus = (typeof INDIA_ELIGIBILITY_STATUSES)[number];

export const BUSINESS_SERVICE_SCOPES = [
  'LOCAL',
  'DISTRICT',
  'STATE',
  'PAN_INDIA',
] as const;

export type BusinessServiceScope = (typeof BUSINESS_SERVICE_SCOPES)[number];

export const BUSINESS_SERVICE_SCOPE_LABELS: Record<BusinessServiceScope, string> = {
  LOCAL: 'Local / City',
  DISTRICT: 'District-Wide',
  STATE: 'State-Wide',
  PAN_INDIA: 'Pan-India',
};

export interface IndiaStateSeed {
  code: string;
  name: string;
  type: 'STATE' | 'UNION_TERRITORY';
  districts: readonly string[];
  majorCities: readonly string[];
}

export const INDIA_STATES_AND_UTS: readonly IndiaStateSeed[] = [
  { code: 'AP', name: 'Andhra Pradesh', type: 'STATE', districts: ['Visakhapatnam', 'Vijayawada (NTR)', 'Guntur', 'Tirupati', 'Kakinada', 'Kurnool', 'Anantapur', 'Nellore'], majorCities: ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Tirupati', 'Kakinada'] },
  { code: 'AR', name: 'Arunachal Pradesh', type: 'STATE', districts: ['Itanagar Capital Complex', 'Papum Pare', 'Tawang', 'East Siang', 'Lohit'], majorCities: ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang'] },
  { code: 'AS', name: 'Assam', type: 'STATE', districts: ['Kamrup Metropolitan', 'Dibrugarh', 'Jorhat', 'Cachar', 'Nagaon', 'Sonitpur'], majorCities: ['Guwahati', 'Silchar', 'Dibrugarh', 'Jorhat', 'Tezpur'] },
  { code: 'BR', name: 'Bihar', type: 'STATE', districts: ['Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur', 'Darbhanga', 'Purnia'], majorCities: ['Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur', 'Darbhanga'] },
  { code: 'CG', name: 'Chhattisgarh', type: 'STATE', districts: ['Raipur', 'Durg', 'Bilaspur', 'Korba', 'Raigarh', 'Bastar'], majorCities: ['Raipur', 'Bhilai', 'Bilaspur', 'Korba', 'Durg'] },
  { code: 'GA', name: 'Goa', type: 'STATE', districts: ['North Goa', 'South Goa'], majorCities: ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa'] },
  { code: 'GJ', name: 'Gujarat', type: 'STATE', districts: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar', 'Bhavnagar', 'Jamnagar', 'Kutch'], majorCities: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar'] },
  { code: 'HR', name: 'Haryana', type: 'STATE', districts: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Hisar', 'Karnal', 'Sonipat'], majorCities: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Hisar'] },
  { code: 'HP', name: 'Himachal Pradesh', type: 'STATE', districts: ['Shimla', 'Kangra', 'Mandi', 'Solan', 'Kullu', 'Hamirpur'], majorCities: ['Shimla', 'Dharamshala', 'Solan', 'Mandi', 'Baddi'] },
  { code: 'JH', name: 'Jharkhand', type: 'STATE', districts: ['Ranchi', 'East Singhbhum', 'Dhanbad', 'Bokaro', 'Hazaribagh', 'Deoghar'], majorCities: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro'] },
  { code: 'KA', name: 'Karnataka', type: 'STATE', districts: ['Bengaluru Urban', 'Bengaluru Rural', 'Mysuru', 'Dakshina Kannada', 'Hubballi-Dharwad', 'Belagavi', 'Udupi', 'Tumakuru', 'Kalaburagi'], majorCities: ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Belagavi'] },
  { code: 'KL', name: 'Kerala', type: 'STATE', districts: ['Ernakulam', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur', 'Kottayam', 'Palakkad'], majorCities: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur', 'Kollam'] },
  { code: 'MP', name: 'Madhya Pradesh', type: 'STATE', districts: ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Rewa'], majorCities: ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain'] },
  { code: 'MH', name: 'Maharashtra', type: 'STATE', districts: ['Mumbai City', 'Mumbai Suburban', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Chhatrapati Sambhajinagar', 'Kolhapur', 'Solapur'], majorCities: ['Mumbai', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Navi Mumbai'] },
  { code: 'MN', name: 'Manipur', type: 'STATE', districts: ['Imphal West', 'Imphal East', 'Thoubal', 'Bishnupur', 'Churachandpur'], majorCities: ['Imphal', 'Thoubal', 'Kakching'] },
  { code: 'ML', name: 'Meghalaya', type: 'STATE', districts: ['East Khasi Hills', 'West Garo Hills', 'Ri-Bhoi', 'West Jaintia Hills'], majorCities: ['Shillong', 'Tura', 'Jowai'] },
  { code: 'MZ', name: 'Mizoram', type: 'STATE', districts: ['Aizawl', 'Lunglei', 'Champhai', 'Kolasib'], majorCities: ['Aizawl', 'Lunglei', 'Champhai'] },
  { code: 'NL', name: 'Nagaland', type: 'STATE', districts: ['Kohima', 'Dimapur', 'Mokokchung', 'Chumoukedima'], majorCities: ['Dimapur', 'Kohima', 'Mokokchung'] },
  { code: 'OD', name: 'Odisha', type: 'STATE', districts: ['Khordha', 'Cuttack', 'Sundargarh', 'Ganjam', 'Sambalpur', 'Puri'], majorCities: ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Berhampur', 'Sambalpur'] },
  { code: 'PB', name: 'Punjab', type: 'STATE', districts: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'SAS Nagar (Mohali)', 'Bathinda'], majorCities: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Mohali', 'Patiala'] },
  { code: 'RJ', name: 'Rajasthan', type: 'STATE', districts: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Alwar'], majorCities: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer'] },
  { code: 'SK', name: 'Sikkim', type: 'STATE', districts: ['Gangtok', 'Namchi', 'Pakyong', 'Gyalshing'], majorCities: ['Gangtok', 'Namchi', 'Rangpo'] },
  { code: 'TN', name: 'Tamil Nadu', type: 'STATE', districts: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Erode', 'Vellore', 'Thanjavur', 'Hosur (Krishnagiri)', 'Chengalpattu', 'Tiruppur'], majorCities: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tiruppur'] },
  { code: 'TS', name: 'Telangana', type: 'STATE', districts: ['Hyderabad', 'Rangareddy', 'Medchal-Malkajgiri', 'Warangal', 'Nizamabad', 'Khammam', 'Karimnagar'], majorCities: ['Hyderabad', 'Warangal', 'Nizamabad', 'Karimnagar', 'Khammam'] },
  { code: 'TR', name: 'Tripura', type: 'STATE', districts: ['West Tripura', 'Gomati', 'Dhalai', 'North Tripura'], majorCities: ['Agartala', 'Udaipur', 'Dharmanagar'] },
  { code: 'UP', name: 'Uttar Pradesh', type: 'STATE', districts: ['Lucknow', 'Gautam Buddha Nagar (Noida)', 'Ghaziabad', 'Kanpur Nagar', 'Varanasi', 'Agra', 'Prayagraj', 'Meerut', 'Gorakhpur'], majorCities: ['Lucknow', 'Noida', 'Ghaziabad', 'Kanpur', 'Varanasi', 'Agra'] },
  { code: 'UK', name: 'Uttarakhand', type: 'STATE', districts: ['Dehradun', 'Haridwar', 'Nainital', 'Udham Singh Nagar', 'Pauri Garhwal'], majorCities: ['Dehradun', 'Haridwar', 'Haldwani', 'Roorkee', 'Rudrapur'] },
  { code: 'WB', name: 'West Bengal', type: 'STATE', districts: ['Kolkata', 'North 24 Parganas', 'South 24 Parganas', 'Howrah', 'Hooghly', 'Darjeeling', 'Paschim Bardhaman'], majorCities: ['Kolkata', 'Howrah', 'Siliguri', 'Durgapur', 'Asansol'] },
  { code: 'AN', name: 'Andaman and Nicobar Islands', type: 'UNION_TERRITORY', districts: ['South Andaman', 'North and Middle Andaman', 'Nicobar'], majorCities: ['Sri Vijaya Puram (Port Blair)'] },
  { code: 'CH', name: 'Chandigarh', type: 'UNION_TERRITORY', districts: ['Chandigarh'], majorCities: ['Chandigarh'] },
  { code: 'DN', name: 'Dadra and Nagar Haveli and Daman and Diu', type: 'UNION_TERRITORY', districts: ['Dadra and Nagar Haveli', 'Daman', 'Diu'], majorCities: ['Silvassa', 'Daman', 'Diu'] },
  { code: 'DL', name: 'Delhi (NCT)', type: 'UNION_TERRITORY', districts: ['New Delhi', 'Central Delhi', 'South Delhi', 'North Delhi', 'East Delhi', 'West Delhi', 'South West Delhi'], majorCities: ['New Delhi', 'Delhi'] },
  { code: 'JK', name: 'Jammu and Kashmir', type: 'UNION_TERRITORY', districts: ['Srinagar', 'Jammu', 'Baramulla', 'Anantnag', 'Udhampur'], majorCities: ['Srinagar', 'Jammu', 'Anantnag'] },
  { code: 'LA', name: 'Ladakh', type: 'UNION_TERRITORY', districts: ['Leh', 'Kargil'], majorCities: ['Leh', 'Kargil'] },
  { code: 'LD', name: 'Lakshadweep', type: 'UNION_TERRITORY', districts: ['Lakshadweep'], majorCities: ['Kavaratti', 'Agatti'] },
  { code: 'PY', name: 'Puducherry', type: 'UNION_TERRITORY', districts: ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'], majorCities: ['Puducherry', 'Karaikal'] },
] as const;

export interface BusinessCategorySeed {
  slug: string;
  name: string;
  description: string;
  subcategories: readonly string[];
  icon: string;
  sortOrder: number;
}

export const DEFAULT_BUSINESS_CATEGORIES: readonly BusinessCategorySeed[] = [
  {
    slug: 'information-technology',
    name: 'Information Technology',
    description: 'IT infrastructure, cloud services, cybersecurity, networking, and managed support.',
    subcategories: ['Cloud & DevOps', 'Cybersecurity', 'IT Managed Services', 'Networking & Hardware', 'Enterprise Systems'],
    icon: 'server-outline',
    sortOrder: 1,
  },
  {
    slug: 'software-development',
    name: 'Software Development',
    description: 'Web apps, mobile apps, SaaS engineering, AI/ML solutions, and custom software.',
    subcategories: ['SaaS Products', 'Mobile App Development', 'Web Platforms', 'AI & Automation', 'QA & Testing'],
    icon: 'code-slash-outline',
    sortOrder: 2,
  },
  {
    slug: 'education-and-training',
    name: 'Education and Training',
    description: 'EdTech, skill academies, corporate training, coaching institutes, and vocational programs.',
    subcategories: ['EdTech Platforms', 'Corporate Upskilling', 'Technical & Coding Bootcamps', 'Vocational Training', 'Test Preparation'],
    icon: 'school-outline',
    sortOrder: 3,
  },
  {
    slug: 'healthcare',
    name: 'Healthcare',
    description: 'Clinics, diagnostics, HealthTech, pharmaceuticals, wellness, and medical equipment.',
    subcategories: ['HealthTech & Telemedicine', 'Diagnostics & Labs', 'Clinics & Hospitals', 'Pharma & Medical Supplies', 'Preventive Wellness'],
    icon: 'medkit-outline',
    sortOrder: 4,
  },
  {
    slug: 'manufacturing',
    name: 'Manufacturing',
    description: 'Industrial units, OEM suppliers, machinery, textiles, electronics, and packaging.',
    subcategories: ['Industrial Machinery', 'Precision Components', 'Textiles & Apparel', 'Electronics Assembly', 'Packaging & Polymers'],
    icon: 'construct-outline',
    sortOrder: 5,
  },
  {
    slug: 'retail-and-wholesale',
    name: 'Retail and Wholesale',
    description: 'D2C brands, B2B distribution, wholesale trading, franchise stores, and e-commerce.',
    subcategories: ['B2B Wholesale Distribution', 'D2C & E-Commerce', 'FMCG Supply', 'Franchise Retail', 'Showrooms & Dealerships'],
    icon: 'storefront-outline',
    sortOrder: 6,
  },
  {
    slug: 'agriculture',
    name: 'Agriculture',
    description: 'AgriTech, farm produce supply chains, dairy, organic inputs, and food processing.',
    subcategories: ['AgriTech & Smart Farming', 'Food Processing', 'Seeds, Fertilizers & Inputs', 'Dairy & Livestock', 'Cold Chain & Grading'],
    icon: 'leaf-outline',
    sortOrder: 7,
  },
  {
    slug: 'food-and-hospitality',
    name: 'Food and Hospitality',
    description: 'Cloud kitchens, commercial catering, packaged foods, hotels, and franchise QSRs.',
    subcategories: ['Packaged Food & Beverage', 'Cloud Kitchens & Catering', 'Hotels & Resorts', 'QSR & Cafe Chains', 'Commercial Kitchen Supply'],
    icon: 'restaurant-outline',
    sortOrder: 8,
  },
  {
    slug: 'construction-and-real-estate',
    name: 'Construction and Real Estate',
    description: 'Civil contracting, architecture, interiors, commercial spaces, and building materials.',
    subcategories: ['Civil & Infrastructure', 'Architecture & Interior Design', 'Commercial Leasing', 'Building Materials', 'Solar & Facility Engineering'],
    icon: 'business-outline',
    sortOrder: 9,
  },
  {
    slug: 'finance-and-professional-services',
    name: 'Finance and Professional Services',
    description: 'CA/CS compliance, taxation, accounting, legal advisory, FinTech, and insurance.',
    subcategories: ['Chartered Accountancy & GST', 'Company Secretarial & Legal', 'FinTech & Payments', 'Corporate Tax Advisory', 'Insurance & Risk'],
    icon: 'cash-outline',
    sortOrder: 10,
  },
  {
    slug: 'digital-marketing',
    name: 'Digital Marketing',
    description: 'Performance marketing, SEO, creator media, B2B lead generation, and branding agencies.',
    subcategories: ['Performance Ads & SEO', 'B2B Lead Generation', 'Brand Identity & Design', 'Creator & Influencer Campaigns', 'Video Production'],
    icon: 'megaphone-outline',
    sortOrder: 11,
  },
  {
    slug: 'logistics-and-transportation',
    name: 'Logistics and Transportation',
    description: 'Last-mile delivery, freight forwarding, warehousing, EV fleets, and supply chain tech.',
    subcategories: ['Freight & Fleet Operations', 'Warehousing & Fulfillment', 'Last-Mile & Courier', 'Cold Chain Logistics', 'Supply Chain SaaS'],
    icon: 'car-outline',
    sortOrder: 12,
  },
  {
    slug: 'consulting',
    name: 'Consulting',
    description: 'Management consulting, operations turnaround, HR advisory, and export/go-to-market.',
    subcategories: ['Business & Growth Strategy', 'HR & Talent Advisory', 'Export & Trade Advisory', 'Operations & Lean', 'ISO & Quality Systems'],
    icon: 'compass-outline',
    sortOrder: 13,
  },
  {
    slug: 'startups-and-innovation',
    name: 'Startups and Innovation',
    description: 'Early-stage ventures, deep-tech R&D, SaaS founders, incubators, and angel networks.',
    subcategories: ['DPIIT Startups', 'DeepTech & Hardware', 'CleanTech & EV', 'B2B SaaS Ventures', 'Incubators & Accelerators'],
    icon: 'rocket-outline',
    sortOrder: 14,
  },
  {
    slug: 'other-businesses',
    name: 'Other Businesses',
    description: 'Specialized B2B services, regional enterprises, and emerging Indian commercial sectors.',
    subcategories: ['Print & Signage', 'Events & Exhibitions', 'Security & Facility Services', 'General B2B Services'],
    icon: 'grid-outline',
    sortOrder: 15,
  },
] as const;

export interface BusinessCategoryItem {
  id: string;
  slug: string;
  name: string;
  description?: string;
  subcategories: string[];
  icon?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IndiaLocationItem {
  id: string;
  code: string;
  name: string;
  type: 'STATE' | 'UNION_TERRITORY';
  districts: string[];
  majorCities: string[];
  isActive: boolean;
  updatedAt: string;
}

export interface BusinessOperatingAddress {
  addressLine?: string;
  country?: string;
  state?: string;
  district?: string;
  city?: string;
  pinCode?: string;
}

export interface BusinessServiceAreas {
  scope: BusinessServiceScope;
  states: string[];
  districts: string[];
  cities: string[];
}

export interface PlatformPoliciesConfig {
  id: string;
  indiaEligibility: {
    enforcedCountry: string;
    callingCode: string;
    currency: string;
    requireIndianStateAndPin: boolean;
    requireIndianPhoneVerification: boolean;
    allowFutureCountries: boolean;
    supportedCountries: string[];
    restrictedUserNotice: string;
    legalReviewRequired: boolean;
  };
  businessVerification: {
    requireVerifiedForPublicBadge: boolean;
    acceptedDocumentTypes: string[];
    reviewSlaHours: number;
    verificationGuidelines: string;
    legalReviewRequired: boolean;
  };
  businessVideoCategories: {
    businessOnlyStrict: boolean;
    allowedCategories: string[];
    requireBusinessDeclaration: boolean;
  };
  contentModeration: {
    prePublishApprovalRequired: boolean;
    prohibitedContentSummary: string;
    appealWindowDays: number;
  };
  projectCommissionDisclosure: {
    defaultRateBps: number;
    disclosureText: string;
    legalReviewRequired: boolean;
  };
  subscriptionDisclosure: {
    monthlyPricePaise: number;
    freeTrialDays: number;
    enforceMembershipAccessPolicy: boolean;
    preserveDataOnExpiry: boolean;
    disclosureText: string;
  };
  rewardPointsPolicy: {
    pointsNonCashNotice: string;
    requireAdminApprovalAbovePoints: number;
    legalReviewRequired: boolean;
  };
  dataPrivacyConsent: {
    activePolicyVersion: string;
    dpdpConsentSummary: string;
    protectPrivateContactsByDefault: boolean;
    legalReviewRequired: boolean;
  };
  updatedAt: string;
}
