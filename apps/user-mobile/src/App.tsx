import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { VToastProvider } from './components/ui';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  parseVerificationDeepLink,
  subscribeUserNotificationTaps,
  UserNotificationRouteTarget,
} from './lib/pushNotifications';
import { socketManager } from './lib/socket';
import { ChatScreen } from './screens/ChatScreen';
import { ConversationInfoScreen } from './screens/ConversationInfoScreen';
import { CreateProjectScreen } from './screens/CreateProjectScreen';
import { DiscoverScreen } from './screens/DiscoverScreen';
import { EditProfessionalProfileScreen } from './screens/EditProfessionalProfileScreen';
import { ForgotPasswordScreen } from './screens/ForgotPasswordScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { MessagesInboxScreen } from './screens/MessagesInboxScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { OpportunitiesScreen } from './screens/OpportunitiesScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { ProfileSetupScreen } from './screens/ProfileSetupScreen';
import { ProjectDetailsScreen } from './screens/ProjectDetailsScreen';
import { ProjectProposalsScreen } from './screens/ProjectProposalsScreen';
import { ProjectWorkspaceScreen } from './screens/ProjectWorkspaceScreen';
import { PublicProfileScreen } from './screens/PublicProfileScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { RewardsHubScreen } from './screens/RewardsHubScreen';
import { BusinessLeadsDashboardScreen } from './screens/BusinessLeadsDashboardScreen';
import { LeadDetailScreen } from './screens/LeadDetailScreen';
import { LeadCrmSettingsScreen } from './screens/LeadCrmSettingsScreen';
import { MyEnquiriesScreen } from './screens/MyEnquiriesScreen';
import { RoleSelectionScreen } from './screens/RoleSelectionScreen';
import { RoleVerificationScreen } from './screens/RoleVerificationScreen';
import { SavedVideosScreen } from './screens/SavedVideosScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SplashScreen } from './screens/SplashScreen';
import {
  CampaignApplicationsScreen,
  CampaignApplyScreen,
  CampaignNegotiationScreen,
} from './screens/sponsorships/CampaignFlowScreens';
import {
  BrandProfileScreen,
  CampaignDetailsScreen,
  CampaignMarketplaceScreen,
  CreateCampaignScreen,
  MyCampaignsScreen,
} from './screens/sponsorships/CampaignMarketplaceScreens';
import {
  AffiliateDashboardScreen,
  CampaignAnalyticsScreen,
  CampaignPaymentHistoryScreen,
  CampaignWorkspaceScreen,
  ContentSubmissionScreen,
} from './screens/sponsorships/CampaignWorkspaceScreens';
import {
  CreatorDashboardScreen,
  CreatorDiscoveryScreen,
  CreatorProfileFormScreen,
  CreatorProfilePreviewScreen,
} from './screens/sponsorships/CreatorHubScreens';
import { SubscriptionBillingScreen } from './screens/subscriptions/SubscriptionBillingScreens';
import { SubscriptionCheckoutScreen } from './screens/subscriptions/SubscriptionCheckoutScreens';
import { SubscriptionHubScreen } from './screens/subscriptions/SubscriptionHubScreen';
import { UploadVideoScreen } from './screens/UploadVideoScreen';
import { VerifyEmailScreen } from './screens/VerifyEmailScreen';
import { VideoTranslationManagerScreen } from './screens/VideoTranslationManagerScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';

type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  VerifyEmail: { initialToken?: string } | undefined;
};

type OnboardingStackParamList = {
  RoleSelection: undefined;
  ProfileSetup: undefined;
};

type MainStackParamList = {
  Tabs: undefined;
  Settings: undefined;
  VerifyEmail: { initialToken?: string } | undefined;
  EditProfile: undefined;
  EditRoles: undefined;
  Notifications: undefined;
  SavedVideos: undefined;
  PublicProfile: { userId: string };
  CreateProject: undefined;
  ProjectDetails: { projectId: string };
  ProjectProposals: { projectId: string };
  ProjectWorkspace: { projectId: string };
  MessagesInbox: undefined;
  Chat: { conversationId: string };
  ConversationInfo: { conversationId: string };
  CampaignMarketplace: undefined;
  CampaignDetails: { campaignId: string };
  CreateCampaign: undefined;
  MyCampaigns: undefined;
  CampaignApply: { campaignId: string };
  CampaignApplications: { campaignId?: string };
  CampaignNegotiation: { applicationId: string };
  CampaignWorkspace: { collaborationId: string };
  ContentSubmission: { collaborationId: string; deliverableId?: string };
  CampaignAnalytics: { mode: 'creator' | 'brand' };
  AffiliateDashboard: undefined;
  CampaignPaymentHistory: undefined;
  CreatorDashboard: undefined;
  CreatorProfileForm: undefined;
  CreatorDiscovery: undefined;
  CreatorProfilePreview: { creatorUserId: string };
  BrandProfile: { brandUserId?: string };
  SubscriptionHub: undefined;
  SubscriptionCheckout: undefined;
  SubscriptionBilling: { initialTab?: 'payments' | 'invoices' | 'cancel' | 'recovery' } | undefined;
  VideoTranslationManager: { videoId?: string; initialTab?: 'tracks' | 'transcript' | 'preferences' | 'usage' } | undefined;
  RewardsHub: undefined;
  BusinessLeads: undefined;
  LeadDetail: { leadId: string };
  LeadCrmSettings: undefined;
  MyEnquiries: undefined;
  RoleVerification: { initialRole?: string } | undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const OnboardingStack = createNativeStackNavigator<OnboardingStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator();
const rootNavRef = createNavigationContainerRef<Record<string, unknown>>();

const MainTabs: React.FC<{
  navigation: {
    navigate: <K extends keyof MainStackParamList>(
      name: K,
      params?: MainStackParamList[K],
    ) => void;
  };
}> = ({ navigation }) => {
  const { theme } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.secondary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: {
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        options={{
          tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} />,
        }}
      >
        {({ navigation: tabNav }) => (
          <HomeScreen
            onOpenNotifications={() => navigation.navigate('Notifications')}
            onOpenMessages={() => navigation.navigate('MessagesInbox')}
            onOpenCreatorProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
            onOpenLanguagePrefs={() =>
              navigation.navigate('VideoTranslationManager', { initialTab: 'preferences' })
            }
            onOpenDiscover={() => tabNav.navigate('Discover')}
            onOpenOpportunities={() => tabNav.navigate('Opportunities')}
            onOpenOwnProfile={() => tabNav.navigate('Profile')}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Discover"
        options={{
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass-outline" color={color} size={size} />
          ),
        }}
      >
        {() => (
          <DiscoverScreen
            onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Create"
        options={{
          tabBarLabel: '',
          tabBarIcon: () => (
            <View style={[styles.createBtn, { backgroundColor: theme.secondary }]}>
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </View>
          ),
        }}
      >
        {({ navigation: tabNav }) => (
          <UploadVideoScreen
            onOpenTranslationManager={(videoId) =>
              navigation.navigate('VideoTranslationManager', { videoId })
            }
            onUploadSuccess={() => tabNav.navigate('Home')}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Opportunities"
        options={{
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="briefcase-outline" color={color} size={size} />
          ),
        }}
      >
        {() => (
          <OpportunitiesScreen
            onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
            onCreateProject={() => navigation.navigate('CreateProject')}
            onOpenWorkspace={(projectId) => navigation.navigate('ProjectWorkspace', { projectId })}
            onOpenSponsorships={() => navigation.navigate('CampaignMarketplace')}
            onOpenCreatorHub={() => navigation.navigate('CreatorDashboard')}
            onOpenBrandCampaigns={() => navigation.navigate('MyCampaigns')}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Profile"
        options={{
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" color={color} size={size} />
          ),
        }}
      >
        {() => (
          <ProfileScreen
            onOpenSettings={() => navigation.navigate('Settings')}
            onEditProfile={() => navigation.navigate('EditProfile')}
            onEditRoles={() => navigation.navigate('EditRoles')}
            onOpenSavedVideos={() => navigation.navigate('SavedVideos')}
            onOpenNotifications={() => navigation.navigate('Notifications')}
            onOpenMessages={() => navigation.navigate('MessagesInbox')}
            onOpenVerifyEmail={() => navigation.navigate('VerifyEmail')}
            onOpenCreatorHub={() => navigation.navigate('CreatorDashboard')}
            onOpenBrandProfile={() => navigation.navigate('BrandProfile', {})}
            onOpenSubscription={() => navigation.navigate('SubscriptionHub')}
            onOpenRewards={() => navigation.navigate('RewardsHub')}
            onOpenBusinessLeads={() => navigation.navigate('BusinessLeads')}
            onOpenMyEnquiries={() => navigation.navigate('MyEnquiries')}
            onOpenRoleVerification={(initialRole) =>
              navigation.navigate('RoleVerification', { initialRole })
            }
            onOpenPublicProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
};

const RootNavigator: React.FC = () => {
  const { isInitializing, isAuthenticated, user } = useAuth();
  const { isDark } = useTheme();
  const [skippedOnboarding, setSkippedOnboarding] = useState(false);
  const [navReady, setNavReady] = useState(false);
  const pendingVerifyTokenRef = useRef<string | null>(null);
  const pendingNotificationRef = useRef<UserNotificationRouteTarget | null>(null);

  const canAccessMainStack = Boolean(isAuthenticated && (user?.onboardingCompleted || skippedOnboarding));

  const flushPendingNavigation = useCallback(() => {
    if (!navReady || !rootNavRef.isReady()) return;

    const verifyToken = pendingVerifyTokenRef.current;
    if (verifyToken && (!isAuthenticated || canAccessMainStack)) {
      pendingVerifyTokenRef.current = null;
      (rootNavRef.navigate as (screen: string, params?: Record<string, unknown>) => void)(
        'VerifyEmail',
        { initialToken: verifyToken },
      );
      return;
    }

    const notifTarget = pendingNotificationRef.current;
    if (notifTarget && canAccessMainStack) {
      pendingNotificationRef.current = null;
      (rootNavRef.navigate as (screen: string, params?: Record<string, unknown>) => void)(
        notifTarget.screen,
        notifTarget.params,
      );
    }
  }, [canAccessMainStack, isAuthenticated, navReady]);

  useEffect(() => {
    if (isAuthenticated) {
      void socketManager.connect();
    } else {
      socketManager.disconnect();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const handleIncomingUrl = (url: string | null | undefined) => {
      const token = parseVerificationDeepLink(url);
      if (!token) return;
      pendingVerifyTokenRef.current = token;
      flushPendingNavigation();
    };

    void Linking.getInitialURL()
      .then(handleIncomingUrl)
      .catch(() => {});

    const linkSub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    const pushSubCleanup = subscribeUserNotificationTaps((target) => {
      pendingNotificationRef.current = target;
      flushPendingNavigation();
    });

    return () => {
      linkSub.remove();
      pushSubCleanup();
    };
  }, [flushPendingNavigation]);

  useEffect(() => {
    flushPendingNavigation();
  }, [flushPendingNavigation]);

  if (isInitializing) {
    return <SplashScreen />;
  }

  return (
    <NavigationContainer
      ref={rootNavRef}
      onReady={() => {
        setNavReady(true);
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {!isAuthenticated ? (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Welcome">
            {({ navigation }) => (
              <WelcomeScreen
                onLogin={() => navigation.navigate('Login')}
                onRegister={() => navigation.navigate('Register')}
              />
            )}
          </AuthStack.Screen>
          <AuthStack.Screen name="Login">
            {({ navigation }) => (
              <LoginScreen
                onBack={() => navigation.goBack()}
                onForgotPassword={() => navigation.navigate('ForgotPassword')}
                onRegister={() => navigation.navigate('Register')}
              />
            )}
          </AuthStack.Screen>
          <AuthStack.Screen name="Register">
            {({ navigation }) => (
              <RegisterScreen
                onBack={() => navigation.goBack()}
                onLogin={() => navigation.navigate('Login')}
              />
            )}
          </AuthStack.Screen>
          <AuthStack.Screen name="ForgotPassword">
            {({ navigation }) => <ForgotPasswordScreen onBack={() => navigation.goBack()} />}
          </AuthStack.Screen>
          <AuthStack.Screen name="VerifyEmail">
            {({ navigation, route }) => (
              <VerifyEmailScreen
                initialToken={route.params?.initialToken}
                onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Login'))}
              />
            )}
          </AuthStack.Screen>
        </AuthStack.Navigator>
      ) : !user?.onboardingCompleted && !skippedOnboarding ? (
        <OnboardingStack.Navigator screenOptions={{ headerShown: false }}>
          <OnboardingStack.Screen name="RoleSelection">
            {({ navigation }) => (
              <RoleSelectionScreen onComplete={() => navigation.navigate('ProfileSetup')} />
            )}
          </OnboardingStack.Screen>
          <OnboardingStack.Screen name="ProfileSetup">
            {({ navigation }) => (
              <ProfileSetupScreen
                onBack={() => navigation.goBack()}
                onComplete={() => setSkippedOnboarding(true)}
              />
            )}
          </OnboardingStack.Screen>
        </OnboardingStack.Navigator>
      ) : (
        <MainStack.Navigator screenOptions={{ headerShown: false }}>
          <MainStack.Screen name="Tabs" component={MainTabs} />
          <MainStack.Screen name="Settings">
            {({ navigation }) => (
              <SettingsScreen
                onBack={() => navigation.goBack()}
                onOpenSubscription={() => navigation.navigate('SubscriptionHub')}
                onOpenLanguagePrefs={() =>
                  navigation.navigate('VideoTranslationManager', { initialTab: 'preferences' })
                }
                onOpenVerifyEmail={() => navigation.navigate('VerifyEmail')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="VerifyEmail">
            {({ navigation, route }) => (
              <VerifyEmailScreen
                initialToken={route.params?.initialToken}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="EditProfile">
            {({ navigation }) => (
              <EditProfessionalProfileScreen onBack={() => navigation.goBack()} />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="EditRoles">
            {({ navigation }) => (
              <RoleSelectionScreen
                onBack={() => navigation.goBack()}
                onComplete={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="Notifications">
            {({ navigation }) => <NotificationsScreen onBack={() => navigation.goBack()} />}
          </MainStack.Screen>
          <MainStack.Screen name="SavedVideos">
            {({ navigation }) => <SavedVideosScreen onBack={() => navigation.goBack()} />}
          </MainStack.Screen>
          <MainStack.Screen name="PublicProfile">
            {({ navigation, route }) => (
              <PublicProfileScreen
                userId={route.params.userId}
                onBack={() => navigation.goBack()}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
                onOpenProfile={(targetUserId) => navigation.push('PublicProfile', { userId: targetUserId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreateProject">
            {({ navigation }) => (
              <CreateProjectScreen
                onBack={() => navigation.goBack()}
                onCreated={(projectId) => navigation.replace('ProjectDetails', { projectId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="ProjectDetails">
            {({ navigation, route }) => (
              <ProjectDetailsScreen
                projectId={route.params.projectId}
                onBack={() => navigation.goBack()}
                onOpenOwnerProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
                onOpenProposals={(projectId) => navigation.navigate('ProjectProposals', { projectId })}
                onOpenWorkspace={(projectId) => navigation.navigate('ProjectWorkspace', { projectId })}
                onOpenProject={(projectId) => navigation.push('ProjectDetails', { projectId })}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="ProjectProposals">
            {({ navigation, route }) => (
              <ProjectProposalsScreen
                projectId={route.params.projectId}
                onBack={() => navigation.goBack()}
                onOpenApplicantProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
                onOpenWorkspace={(projectId) => navigation.navigate('ProjectWorkspace', { projectId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="ProjectWorkspace">
            {({ navigation, route }) => (
              <ProjectWorkspaceScreen
                projectId={route.params.projectId}
                onBack={() => navigation.goBack()}
                onOpenTeamChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="MessagesInbox">
            {({ navigation }) => (
              <MessagesInboxScreen
                onBack={() => navigation.goBack()}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
                onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="Chat">
            {({ navigation, route }) => (
              <ChatScreen
                conversationId={route.params.conversationId}
                onBack={() => navigation.goBack()}
                onOpenInfo={(conversationId) =>
                  navigation.navigate('ConversationInfo', { conversationId })
                }
                onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
                onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
                onOpenLead={(leadId) => navigation.navigate('LeadDetail', { leadId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="ConversationInfo">
            {({ navigation, route }) => (
              <ConversationInfoScreen
                conversationId={route.params.conversationId}
                onBack={() => navigation.goBack()}
                onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
                onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
                onDeletedConversation={() => navigation.navigate('MessagesInbox')}
              />
            )}
          </MainStack.Screen>

          {/* Phase 5: Influencer & Sponsorship Marketplace */}
          <MainStack.Screen name="CampaignMarketplace">
            {({ navigation }) => (
              <CampaignMarketplaceScreen
                onBack={() => navigation.goBack()}
                onOpenCampaign={(campaignId) => navigation.navigate('CampaignDetails', { campaignId })}
                onCreateCampaign={() => navigation.navigate('CreateCampaign')}
                onOpenCreatorHub={() => navigation.navigate('CreatorDashboard')}
                onOpenCreatorDiscovery={() => navigation.navigate('CreatorDiscovery')}
                onOpenBrandProfile={() => navigation.navigate('BrandProfile', {})}
                onOpenMyCampaigns={() => navigation.navigate('MyCampaigns')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignDetails">
            {({ navigation, route }) => (
              <CampaignDetailsScreen
                campaignId={route.params.campaignId}
                onBack={() => navigation.goBack()}
                onApply={(campaignId) => navigation.navigate('CampaignApply', { campaignId })}
                onManageApplicants={(campaignId) =>
                  navigation.navigate('CampaignApplications', { campaignId })
                }
                onOpenBrand={(brandUserId) => navigation.navigate('BrandProfile', { brandUserId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreateCampaign">
            {({ navigation }) => (
              <CreateCampaignScreen
                onBack={() => navigation.goBack()}
                onCreated={(campaignId) => navigation.replace('CampaignDetails', { campaignId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="MyCampaigns">
            {({ navigation }) => (
              <MyCampaignsScreen
                onBack={() => navigation.goBack()}
                onCreateCampaign={() => navigation.navigate('CreateCampaign')}
                onOpenCampaign={(campaignId) => navigation.navigate('CampaignDetails', { campaignId })}
                onManageApplicants={(campaignId) =>
                  navigation.navigate('CampaignApplications', { campaignId })
                }
                onOpenAnalytics={() => navigation.navigate('CampaignAnalytics', { mode: 'brand' })}
                onOpenPayments={() => navigation.navigate('CampaignPaymentHistory')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignApply">
            {({ navigation, route }) => (
              <CampaignApplyScreen
                campaignId={route.params.campaignId}
                onBack={() => navigation.goBack()}
                onSubmitted={() => navigation.replace('CampaignApplications', {})}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignApplications">
            {({ navigation, route }) => (
              <CampaignApplicationsScreen
                campaignId={route.params.campaignId}
                onBack={() => navigation.goBack()}
                onOpenNegotiation={(applicationId) =>
                  navigation.navigate('CampaignNegotiation', { applicationId })
                }
                onOpenCreatorProfile={(creatorUserId) =>
                  navigation.navigate('CreatorProfilePreview', { creatorUserId })
                }
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignNegotiation">
            {({ navigation, route }) => (
              <CampaignNegotiationScreen
                applicationId={route.params.applicationId}
                onBack={() => navigation.goBack()}
                onOpenCollaboration={(collaborationId) =>
                  navigation.navigate('CampaignWorkspace', { collaborationId })
                }
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignWorkspace">
            {({ navigation, route }) => (
              <CampaignWorkspaceScreen
                collaborationId={route.params.collaborationId}
                onBack={() => navigation.goBack()}
                onOpenSubmission={(collaborationId, deliverableId) =>
                  navigation.navigate('ContentSubmission', { collaborationId, deliverableId })
                }
                onOpenPayments={() => navigation.navigate('CampaignPaymentHistory')}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="ContentSubmission">
            {({ navigation, route }) => (
              <ContentSubmissionScreen
                collaborationId={route.params.collaborationId}
                initialDeliverableId={route.params.deliverableId}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignAnalytics">
            {({ navigation, route }) => (
              <CampaignAnalyticsScreen
                mode={route.params.mode}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="AffiliateDashboard">
            {({ navigation }) => <AffiliateDashboardScreen onBack={() => navigation.goBack()} />}
          </MainStack.Screen>
          <MainStack.Screen name="CampaignPaymentHistory">
            {({ navigation }) => (
              <CampaignPaymentHistoryScreen onBack={() => navigation.goBack()} />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreatorDashboard">
            {({ navigation }) => (
              <CreatorDashboardScreen
                onBack={() => navigation.goBack()}
                onEditProfile={() => navigation.navigate('CreatorProfileForm')}
                onOpenAnalytics={() => navigation.navigate('CampaignAnalytics', { mode: 'creator' })}
                onOpenAffiliate={() => navigation.navigate('AffiliateDashboard')}
                onOpenPayments={() => navigation.navigate('CampaignPaymentHistory')}
                onOpenCampaigns={() => navigation.navigate('CampaignMarketplace')}
                onOpenApplications={() => navigation.navigate('CampaignApplications', {})}
                onOpenWorkspace={(collaborationId) =>
                  navigation.navigate('CampaignWorkspace', { collaborationId })
                }
                onOpenRewards={() => navigation.navigate('RewardsHub')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreatorProfileForm">
            {({ navigation }) => (
              <CreatorProfileFormScreen
                onBack={() => navigation.goBack()}
                onSaved={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreatorDiscovery">
            {({ navigation }) => (
              <CreatorDiscoveryScreen
                onBack={() => navigation.goBack()}
                onOpenCreator={(creatorUserId) =>
                  navigation.navigate('CreatorProfilePreview', { creatorUserId })
                }
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="CreatorProfilePreview">
            {({ navigation, route }) => (
              <CreatorProfilePreviewScreen
                creatorUserId={route.params.creatorUserId}
                onBack={() => navigation.goBack()}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="BrandProfile">
            {({ navigation, route }) => (
              <BrandProfileScreen
                brandUserId={route.params.brandUserId}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="SubscriptionHub">
            {({ navigation }) => (
              <SubscriptionHubScreen
                onBack={() => navigation.goBack()}
                onOpenCheckout={() => navigation.navigate('SubscriptionCheckout')}
                onOpenBilling={(initialTab) =>
                  navigation.navigate('SubscriptionBilling', { initialTab })
                }
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="SubscriptionCheckout">
            {({ navigation }) => (
              <SubscriptionCheckoutScreen
                onBack={() => navigation.goBack()}
                onCompleted={() => navigation.replace('SubscriptionHub')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="SubscriptionBilling">
            {({ navigation, route }) => (
              <SubscriptionBillingScreen
                initialTab={route.params?.initialTab}
                onBack={() => navigation.goBack()}
                onOpenCheckout={() => navigation.navigate('SubscriptionCheckout')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="VideoTranslationManager">
            {({ navigation, route }) => (
              <VideoTranslationManagerScreen
                videoId={route.params?.videoId}
                initialTab={route.params?.initialTab}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="RewardsHub">
            {({ navigation }) => <RewardsHubScreen onBack={() => navigation.goBack()} />}
          </MainStack.Screen>
          <MainStack.Screen name="BusinessLeads">
            {({ navigation }) => (
              <BusinessLeadsDashboardScreen
                onBack={() => navigation.goBack()}
                onOpenLead={(leadId) => navigation.navigate('LeadDetail', { leadId })}
                onOpenSettings={() => navigation.navigate('LeadCrmSettings')}
                onOpenSubscription={() => navigation.navigate('SubscriptionHub')}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="LeadDetail">
            {({ navigation, route }) => (
              <LeadDetailScreen
                leadId={route.params.leadId}
                onBack={() => navigation.goBack()}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="LeadCrmSettings">
            {({ navigation }) => <LeadCrmSettingsScreen onBack={() => navigation.goBack()} />}
          </MainStack.Screen>
          <MainStack.Screen name="MyEnquiries">
            {({ navigation }) => (
              <MyEnquiriesScreen
                onBack={() => navigation.goBack()}
                onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
                onOpenBusinessProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
              />
            )}
          </MainStack.Screen>
          <MainStack.Screen name="RoleVerification">
            {({ navigation, route }) => (
              <RoleVerificationScreen
                initialRole={route.params?.initialRole as never}
                onBack={() => navigation.goBack()}
              />
            )}
          </MainStack.Screen>
        </MainStack.Navigator>
      )}
    </NavigationContainer>
  );
};

const AppShell: React.FC = () => {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.appRoot,
        { backgroundColor: theme.background },
        Platform.OS === 'web' ? (styles.webViewport as object) : null,
      ]}
    >
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </View>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <VToastProvider>
          <AppShell />
        </VToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
    minHeight: 0,
  },
  webViewport: {
    width: '100%',
    maxWidth: 480,
    height: '100vh' as unknown as number,
    maxHeight: '100vh' as unknown as number,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  createBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowColor: '#356DF3',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
});
