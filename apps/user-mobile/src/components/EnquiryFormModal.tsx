import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CustomerEnquiryItem,
  LEAD_CONTACT_METHODS,
  LEAD_SOURCE_LABELS,
  LeadContactMethod,
  LeadSource,
} from '@vyonex/shared-types';
import { createEnquirySchema } from '@vyonex/validation';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { userApi } from '../lib/api';
import { IndiaLocationSelection, VIndiaLocationPicker } from './VIndiaPickers';
import { VAvatar, VBadge, VButton, VCard, VInput, VTintedBand, useVToast } from './ui';

interface EnquiryFormModalProps {
  visible: boolean;
  onClose: () => void;
  businessUserId: string;
  businessName: string;
  source: LeadSource;
  sourceEntityId?: string;
  sourceLabel?: string;
  defaultProductOrService?: string;
  defaultCategory?: string;
}

const CONTACT_METHOD_LABELS: Record<LeadContactMethod, string> = {
  VYONEX_CHAT: 'FIC VYONEX Chat',
  PHONE: 'Phone Call',
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
};

const CONTACT_METHOD_ICONS: Record<LeadContactMethod, keyof typeof Ionicons.glyphMap> = {
  VYONEX_CHAT: 'chatbubbles-outline',
  PHONE: 'call-outline',
  EMAIL: 'mail-outline',
  WHATSAPP: 'logo-whatsapp',
};

export const EnquiryFormModal: React.FC<EnquiryFormModalProps> = ({
  visible,
  onClose,
  businessUserId,
  businessName,
  source,
  sourceEntityId,
  sourceLabel,
  defaultProductOrService,
  defaultCategory,
}) => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showToast } = useVToast();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [productOrService, setProductOrService] = useState('');
  const [enquiryCategory, setEnquiryCategory] = useState('');
  const [budgetRange, setBudgetRange] = useState('');
  const [requirementDescription, setRequirementDescription] = useState('');
  const [preferredContactMethod, setPreferredContactMethod] =
    useState<LeadContactMethod>('VYONEX_CHAT');
  const [preferredContactTime, setPreferredContactTime] = useState('');
  const [location, setLocation] = useState<IndiaLocationSelection>({
    country: 'India',
    state: user?.location?.state,
    district: user?.location?.district,
    city: user?.location?.city,
    pinCode: user?.location?.pinCode,
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedEnquiry, setSubmittedEnquiry] = useState<CustomerEnquiryItem | null>(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setSubmittedEnquiry(null);
    setCustomerName(user?.fullName ?? '');
    setCustomerPhone(user?.phoneNumber ?? '');
    setCustomerEmail(user?.email ?? '');
    setCustomerCompany(user?.businessName ?? '');
    setProductOrService(defaultProductOrService ?? '');
    setEnquiryCategory(defaultCategory ?? '');
    setBudgetRange('');
    setRequirementDescription('');
    setPreferredContactMethod(user ? 'VYONEX_CHAT' : 'PHONE');
    setPreferredContactTime('');
    setLocation({
      country: 'India',
      state: user?.location?.state,
      district: user?.location?.district,
      city: user?.location?.city,
      pinCode: user?.location?.pinCode,
    });
  }, [visible, user, defaultProductOrService, defaultCategory]);

  const handleSubmit = async () => {
    setError(null);
    const parsed = createEnquirySchema.safeParse({
      businessUserId,
      source,
      sourceEntityId,
      sourceLabel,
      customerName,
      customerPhone,
      customerEmail: customerEmail.trim() || undefined,
      customerCompany: customerCompany.trim() || undefined,
      location,
      enquiryCategory: enquiryCategory.trim() || undefined,
      productOrService: productOrService.trim() || undefined,
      budgetRange: budgetRange.trim() || undefined,
      requirementDescription,
      preferredContactMethod,
      preferredContactTime: preferredContactTime.trim() || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review enquiry details');
      return;
    }

    setSubmitting(true);
    try {
      const res = await userApi.leads.submitEnquiry(parsed.data);
      setSubmittedEnquiry(res.data);
      showToast('Enquiry Sent', `Ref ${res.data.referenceNumber} delivered`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send enquiry');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === 'web' ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <LinearGradient
            colors={['#14213D', '#356DF3']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroHeader}
          >
            <VAvatar name={businessName} size="md" />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroEyebrow}>BUSINESS ENQUIRY</Text>
              <Text style={styles.heroTitle} numberOfLines={1}>
                {businessName}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </LinearGradient>

          <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
            <VTintedBand tone="blue" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="compass-outline" size={18} color="#356DF3" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#356DF3' }}>
                  ENQUIRY SOURCE
                </Text>
                <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary }} numberOfLines={1}>
                  {sourceLabel || LEAD_SOURCE_LABELS[source]}
                </Text>
              </View>
            </VTintedBand>

            {submittedEnquiry ? (
              <View style={{ gap: 14, paddingVertical: 6 }}>
                <VTintedBand tone="emerald" style={{ gap: 10 }}>
                  <View style={styles.headerRow}>
                    <Ionicons name="checkmark-circle" size={28} color="#16A34A" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: theme.textPrimary }}>
                        Enquiry Delivered
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#16A34A' }}>
                        Ref: {submittedEnquiry.referenceNumber}
                      </Text>
                    </View>
                    <VBadge label={submittedEnquiry.status} tone="success" />
                  </View>
                  {submittedEnquiry.expectedResponseWindowNote && (
                    <Text style={{ fontSize: 12, color: theme.textSecondary }}>
                      {submittedEnquiry.expectedResponseWindowNote}
                    </Text>
                  )}
                  {submittedEnquiry.guestLookupToken && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>
                        Save this secure token to track your enquiry status:
                      </Text>
                      <TouchableOpacity
                        onPress={async () => {
                          await Clipboard.setStringAsync(
                            `Ref: ${submittedEnquiry.referenceNumber} | Token: ${submittedEnquiry.guestLookupToken}`,
                          );
                          showToast('Copied', 'Reference and lookup token copied', 'success');
                        }}
                        style={[styles.tokenBox, { borderColor: theme.border, backgroundColor: theme.surface }]}
                      >
                        <Ionicons name="key-outline" size={16} color={theme.secondary} />
                        <Text numberOfLines={1} style={{ fontSize: 11, color: theme.textPrimary, flex: 1 }}>
                          {submittedEnquiry.guestLookupToken}
                        </Text>
                        <Ionicons name="copy-outline" size={16} color={theme.secondary} />
                      </TouchableOpacity>
                    </View>
                  )}
                </VTintedBand>
                <VButton title="Done" onPress={onClose} />
              </View>
            ) : (
              <>
                {error && (
                  <VTintedBand tone="amber" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="alert-circle-outline" size={18} color="#D97706" />
                    <Text style={{ fontSize: 12, color: '#92400E', fontWeight: '600', flex: 1 }}>{error}</Text>
                  </VTintedBand>
                )}

                <VCard style={{ gap: 10 }}>
                  <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                    Your Contact Information
                  </Text>
                  <VInput
                    label="Full Name *"
                    value={customerName}
                    onChangeText={setCustomerName}
                    placeholder="Full name"
                  />
                  <VInput
                    label="Indian Mobile Number (+91) *"
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    placeholder="+919876543210"
                    keyboardType="phone-pad"
                  />
                  <VInput
                    label="Email Address"
                    value={customerEmail}
                    onChangeText={setCustomerEmail}
                    placeholder="name@company.in"
                    keyboardType="email-address"
                  />
                  <VInput
                    label="Company / Organization"
                    value={customerCompany}
                    onChangeText={setCustomerCompany}
                    placeholder="Optional company name"
                  />
                </VCard>

                <VCard style={{ gap: 10 }}>
                  <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>
                    Requirement &amp; Preferences
                  </Text>
                  <VInput
                    label="Product or Service"
                    value={productOrService}
                    onChangeText={setProductOrService}
                    placeholder="e.g., Custom ERP Integration"
                  />
                  <VInput
                    label="Estimated Budget (INR)"
                    value={budgetRange}
                    onChangeText={setBudgetRange}
                    placeholder="e.g., ₹50,000 – ₹1,50,000"
                  />
                  <Text style={[styles.sectionLbl, { color: theme.textSecondary }]}>
                    Preferred Contact Method
                  </Text>
                  <View style={styles.chipWrap}>
                    {LEAD_CONTACT_METHODS.map((m) => {
                      const active = preferredContactMethod === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          onPress={() => setPreferredContactMethod(m)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? theme.secondary : theme.surfaceSubtle,
                              borderColor: active ? theme.secondary : theme.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name={CONTACT_METHOD_ICONS[m]}
                            size={13}
                            color={active ? '#FFFFFF' : theme.textSecondary}
                          />
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '700',
                              color: active ? '#FFFFFF' : theme.textSecondary,
                            }}
                          >
                            {CONTACT_METHOD_LABELS[m]}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <VInput
                    label="Preferred Callback Time"
                    value={preferredContactTime}
                    onChangeText={setPreferredContactTime}
                    placeholder="e.g., Weekdays 10 AM – 1 PM IST"
                  />
                  <VIndiaLocationPicker
                    compact
                    value={location}
                    onChange={(next) => setLocation(next)}
                  />
                  <VInput
                    label="Requirement Description *"
                    value={requirementDescription}
                    onChangeText={setRequirementDescription}
                    placeholder="Describe scope, quantity, timelines (min 10 chars)..."
                    multiline
                    numberOfLines={4}
                    style={{ minHeight: 88, textAlignVertical: 'top' }}
                  />
                </VCard>

                <VButton
                  title={submitting ? 'Submitting Enquiry...' : 'Submit Business Enquiry'}
                  onPress={() => void handleSubmit()}
                  loading={submitting}
                  disabled={submitting}
                  leftIcon={<Ionicons name="send-outline" size={16} color="#FFFFFF" />}
                />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#35C9D0',
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scrollBody: {
    padding: 16,
    gap: 12,
    paddingBottom: 30,
  },
  cardHeading: {
    fontSize: 14,
    fontWeight: '800',
  },
  sectionLbl: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  tokenBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
});
