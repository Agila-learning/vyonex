import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { VToastProvider } from './components/ui';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import {
  buildNotificationNavigationAction,
  extractActiveMainTab,
  MainTabName,
} from './lib/navigationHelpers';
import {
  ensureUserNotificationChannel,
  parseResetPasswordDeepLink,
  parseVerificationDeepLink,
  subscribeUserForegroundPushMessages,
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
import { NetworkHubScreen } from './screens/NetworkHubScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { OpportunitiesScreen } from './screens/OpportunitiesScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { ProfileSetupScreen } from './screens/ProfileSetupScreen';
import { ProfileViewsScreen } from './screens/ProfileViewsScreen';
import { JobsHubScreen } from './screens/jobs/JobsHubScreen';
import { CreateJobScreen } from './screens/jobs/CreateJobScreen';
import { JobDetailsScreen } from './screens/jobs/JobDetailsScreen';
import { FeedPostsScreen } from './screens/FeedPostsScreen';
import { CreatePostScreen } from './screens/CreatePostScreen';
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
import { UploadStoryScreen } from './screens/UploadStoryScreen';
import { UserAnalyticsScreen } from './screens/UserAnalyticsScreen';
import { VerifyEmailScreen } from './screens/VerifyEmailScreen';
import { VideoTranslationManagerScreen } from './screens/VideoTranslationManagerScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';

type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  ForgotPassword: { initialResetToken?: string } | undefined;
  VerifyEmail: { initialToken?: string } | undefined;
};

type OnboardingStackParamList = {
  RoleSelection: undefined;
  ProfileSetup: undefined;
};

type RootAuthenticatedParamList = {
  MainTabs:
    | {
        screen?: MainTabName;
        params?: { screen?: string; params?: Record<string, unknown>; initial?: boolean };
      }
    | undefined;
  UploadStory: undefined;
  VerifyEmail: { initialToken?: string } | undefined;
};

type MainStackParamList = {
  HomeRoot: undefined;
  DiscoverRoot: undefined;
  CreateRoot: undefined;
  OpportunitiesRoot: undefined;
  ProfileRoot: undefined;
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
  RewardsHub: { focusScratchCardId?: string } | undefined;
  BusinessLeads: undefined;
  LeadDetail: { leadId: string };
  LeadCrmSettings: undefined;
  MyEnquiries: undefined;
  RoleVerification: { initialRole?: string } | undefined;
  UploadStory: undefined;
  UserAnalytics: undefined;
  NetworkHub: { initialTab?: 'connections' | 'requests' | 'followers' | 'following' } | undefined;
  ProfileViews: undefined;
  JobsHub: undefined;
  CreateJob: undefined;
  JobDetails: { jobId: string };
  FeedPosts: undefined;
  CreatePost: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const OnboardingStack = createNativeStackNavigator<OnboardingStackParamList>();
const RootStack = createNativeStackNavigator<RootAuthenticatedParamList>();
const HomeStack = createNativeStackNavigator<MainStackParamList>();
const DiscoverStack = createNativeStackNavigator<MainStackParamList>();
const CreateStack = createNativeStackNavigator<MainStackParamList>();
const OpportunitiesStack = createNativeStackNavigator<MainStackParamList>();
const ProfileStack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator();
const rootNavRef = createNavigationContainerRef<Record<string, unknown>>();

type TabStackCreator = ReturnType<typeof createNativeStackNavigator<MainStackParamList>>;

/**
 * Registers all shared authenticated detail and secondary screens inside each tab stack so
 * navigating anywhere in the authenticated app preserves the active tab's back stack and keeps
 * the bottom navigation bar consistently visible.
 */
function renderSharedDetailScreens(StackNav: TabStackCreator) {
  return (
    <>
      <StackNav.Screen name="Settings">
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
      </StackNav.Screen>
      <StackNav.Screen name="EditProfile">
        {({ navigation }) => (
          <EditProfessionalProfileScreen onBack={() => navigation.goBack()} />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="EditRoles">
        {({ navigation }) => (
          <RoleSelectionScreen
            onBack={() => navigation.goBack()}
            onComplete={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="Notifications">
        {({ navigation }) => (
          <NotificationsScreen
            onBack={() => navigation.goBack()}
            onNavigate={(screen, params) => {
              if (screen === 'Tabs') {
                (navigation.getParent() as { navigate?: (tab: MainTabName) => void } | undefined)?.navigate?.('Home');
                return;
              }
              (navigation.navigate as (s: string, p?: Record<string, unknown>) => void)(
                screen,
                params,
              );
            }}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="SavedVideos">
        {({ navigation }) => <SavedVideosScreen onBack={() => navigation.goBack()} />}
      </StackNav.Screen>
      <StackNav.Screen name="PublicProfile">
        {({ navigation, route }) => (
          <PublicProfileScreen
            userId={route.params.userId}
            onBack={() => navigation.goBack()}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
            onOpenProfile={(targetUserId) => navigation.push('PublicProfile', { userId: targetUserId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreateProject">
        {({ navigation }) => (
          <CreateProjectScreen
            onBack={() => navigation.goBack()}
            onCreated={(projectId) => navigation.replace('ProjectDetails', { projectId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="ProjectDetails">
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
      </StackNav.Screen>
      <StackNav.Screen name="ProjectProposals">
        {({ navigation, route }) => (
          <ProjectProposalsScreen
            projectId={route.params.projectId}
            onBack={() => navigation.goBack()}
            onOpenApplicantProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
            onOpenWorkspace={(projectId) => navigation.navigate('ProjectWorkspace', { projectId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="ProjectWorkspace">
        {({ navigation, route }) => (
          <ProjectWorkspaceScreen
            projectId={route.params.projectId}
            onBack={() => navigation.goBack()}
            onOpenTeamChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="MessagesInbox">
        {({ navigation }) => (
          <MessagesInboxScreen
            onBack={() => navigation.goBack()}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
            onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="Chat">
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
      </StackNav.Screen>
      <StackNav.Screen name="ConversationInfo">
        {({ navigation, route }) => (
          <ConversationInfoScreen
            conversationId={route.params.conversationId}
            onBack={() => navigation.goBack()}
            onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
            onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
            onDeletedConversation={() => navigation.navigate('MessagesInbox')}
          />
        )}
      </StackNav.Screen>

      {/* Phase 5: Influencer & Sponsorship Marketplace */}
      <StackNav.Screen name="CampaignMarketplace">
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
      </StackNav.Screen>
      <StackNav.Screen name="CampaignDetails">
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
      </StackNav.Screen>
      <StackNav.Screen name="CreateCampaign">
        {({ navigation }) => (
          <CreateCampaignScreen
            onBack={() => navigation.goBack()}
            onCreated={(campaignId) => navigation.replace('CampaignDetails', { campaignId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="MyCampaigns">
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
      </StackNav.Screen>
      <StackNav.Screen name="CampaignApply">
        {({ navigation, route }) => (
          <CampaignApplyScreen
            campaignId={route.params.campaignId}
            onBack={() => navigation.goBack()}
            onSubmitted={() => navigation.replace('CampaignApplications', {})}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CampaignApplications">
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
      </StackNav.Screen>
      <StackNav.Screen name="CampaignNegotiation">
        {({ navigation, route }) => (
          <CampaignNegotiationScreen
            applicationId={route.params.applicationId}
            onBack={() => navigation.goBack()}
            onOpenCollaboration={(collaborationId) =>
              navigation.navigate('CampaignWorkspace', { collaborationId })
            }
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CampaignWorkspace">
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
      </StackNav.Screen>
      <StackNav.Screen name="ContentSubmission">
        {({ navigation, route }) => (
          <ContentSubmissionScreen
            collaborationId={route.params.collaborationId}
            initialDeliverableId={route.params.deliverableId}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CampaignAnalytics">
        {({ navigation, route }) => (
          <CampaignAnalyticsScreen
            mode={route.params.mode}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="AffiliateDashboard">
        {({ navigation }) => <AffiliateDashboardScreen onBack={() => navigation.goBack()} />}
      </StackNav.Screen>
      <StackNav.Screen name="CampaignPaymentHistory">
        {({ navigation }) => (
          <CampaignPaymentHistoryScreen onBack={() => navigation.goBack()} />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreatorDashboard">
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
      </StackNav.Screen>
      <StackNav.Screen name="CreatorProfileForm">
        {({ navigation }) => (
          <CreatorProfileFormScreen
            onBack={() => navigation.goBack()}
            onSaved={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreatorDiscovery">
        {({ navigation }) => (
          <CreatorDiscoveryScreen
            onBack={() => navigation.goBack()}
            onOpenCreator={(creatorUserId) =>
              navigation.navigate('CreatorProfilePreview', { creatorUserId })
            }
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreatorProfilePreview">
        {({ navigation, route }) => (
          <CreatorProfilePreviewScreen
            creatorUserId={route.params.creatorUserId}
            onBack={() => navigation.goBack()}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="BrandProfile">
        {({ navigation, route }) => (
          <BrandProfileScreen
            brandUserId={route.params.brandUserId}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="SubscriptionHub">
        {({ navigation }) => (
          <SubscriptionHubScreen
            onBack={() => navigation.goBack()}
            onOpenCheckout={() => navigation.navigate('SubscriptionCheckout')}
            onOpenBilling={(initialTab) =>
              navigation.navigate('SubscriptionBilling', { initialTab })
            }
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="SubscriptionCheckout">
        {({ navigation }) => (
          <SubscriptionCheckoutScreen
            onBack={() => navigation.goBack()}
            onCompleted={() => navigation.replace('SubscriptionHub')}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="SubscriptionBilling">
        {({ navigation, route }) => (
          <SubscriptionBillingScreen
            initialTab={route.params?.initialTab}
            onBack={() => navigation.goBack()}
            onOpenCheckout={() => navigation.navigate('SubscriptionCheckout')}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="VideoTranslationManager">
        {({ navigation, route }) => (
          <VideoTranslationManagerScreen
            videoId={route.params?.videoId}
            initialTab={route.params?.initialTab}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="RewardsHub">
        {({ navigation, route }) => (
          <RewardsHubScreen
            focusScratchCardId={route.params?.focusScratchCardId}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="BusinessLeads">
        {({ navigation }) => (
          <BusinessLeadsDashboardScreen
            onBack={() => navigation.goBack()}
            onOpenLead={(leadId) => navigation.navigate('LeadDetail', { leadId })}
            onOpenSettings={() => navigation.navigate('LeadCrmSettings')}
            onOpenSubscription={() => navigation.navigate('SubscriptionHub')}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="LeadDetail">
        {({ navigation, route }) => (
          <LeadDetailScreen
            leadId={route.params.leadId}
            onBack={() => navigation.goBack()}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="LeadCrmSettings">
        {({ navigation }) => <LeadCrmSettingsScreen onBack={() => navigation.goBack()} />}
      </StackNav.Screen>
      <StackNav.Screen name="MyEnquiries">
        {({ navigation }) => (
          <MyEnquiriesScreen
            onBack={() => navigation.goBack()}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
            onOpenBusinessProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="RoleVerification">
        {({ navigation, route }) => (
          <RoleVerificationScreen
            initialRole={route.params?.initialRole as never}
            onBack={() => navigation.goBack()}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="UserAnalytics">
        {({ navigation }) => <UserAnalyticsScreen onBack={() => navigation.goBack()} />}
      </StackNav.Screen>
      <StackNav.Screen name="NetworkHub">
        {({ navigation, route }) => (
          <NetworkHubScreen
            initialTab={route.params?.initialTab}
            onBack={() => navigation.goBack()}
            onOpenPublicProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
            onOpenChat={(conversationId) => navigation.navigate('Chat', { conversationId })}
            onOpenProfileViews={() => navigation.navigate('ProfileViews')}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="ProfileViews">
        {({ navigation }) => (
          <ProfileViewsScreen
            onBack={() => navigation.goBack()}
            onOpenPublicProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="JobsHub">
        {({ navigation }) => (
          <JobsHubScreen
            onBack={() => navigation.goBack()}
            onOpenJob={(jobId) => navigation.navigate('JobDetails', { jobId })}
            onCreateJob={() => navigation.navigate('CreateJob')}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreateJob">
        {({ navigation }) => (
          <CreateJobScreen
            onBack={() => navigation.goBack()}
            onCreated={(jobId) => navigation.replace('JobDetails', { jobId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="JobDetails">
        {({ navigation, route }) => (
          <JobDetailsScreen
            jobId={route.params.jobId}
            onBack={() => navigation.goBack()}
            onOpenPublicProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="FeedPosts">
        {({ navigation }) => (
          <FeedPostsScreen
            onBack={() => navigation.goBack()}
            onCreatePost={() => navigation.navigate('CreatePost')}
            onOpenPublicProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
            onOpenJob={(jobId) => navigation.navigate('JobDetails', { jobId })}
          />
        )}
      </StackNav.Screen>
      <StackNav.Screen name="CreatePost">
        {({ navigation }) => (
          <CreatePostScreen
            onBack={() => navigation.goBack()}
            onCreated={() => navigation.replace('FeedPosts')}
          />
        )}
      </StackNav.Screen>
    </>
  );
}

const HomeTabStackScreen: React.FC<{
  navigation: { navigate: (tab: MainTabName) => void };
}> = ({ navigation: tabNav }) => (
  <HomeStack.Navigator screenOptions={{ headerShown: false }}>
    <HomeStack.Screen name="HomeRoot">
      {({ navigation }) => (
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
          onOpenEditProfile={() => navigation.navigate('EditProfile')}
          onOpenSponsorships={() => navigation.navigate('CampaignMarketplace')}
          onOpenCreatorHub={() => navigation.navigate('CreatorDashboard')}
          onOpenSubscription={() => navigation.navigate('SubscriptionHub')}
          onOpenUploadStory={() => navigation.navigate('UploadStory')}
          onOpenAnalytics={() => navigation.navigate('UserAnalytics')}
          onOpenRewards={() => navigation.navigate('RewardsHub')}
          onOpenRoleVerification={() => navigation.navigate('RoleVerification', {})}
          onOpenBusinessLeads={() => navigation.navigate('BusinessLeads')}
          onOpenSavedVideos={() => navigation.navigate('SavedVideos')}
          onOpenSettings={() => navigation.navigate('Settings')}
          onOpenNetworkHub={(initialTab) =>
            navigation.navigate('NetworkHub', initialTab ? { initialTab } : {})
          }
          onOpenProfileViews={() => navigation.navigate('ProfileViews')}
          onOpenJobsHub={() => navigation.navigate('JobsHub')}
          onOpenFeedPosts={() => navigation.navigate('FeedPosts')}
        />
      )}
    </HomeStack.Screen>
    {renderSharedDetailScreens(HomeStack)}
  </HomeStack.Navigator>
);

const DiscoverTabStackScreen: React.FC<{
  navigation: { navigate: (tab: MainTabName) => void };
}> = ({ navigation: tabNav }) => (
  <DiscoverStack.Navigator screenOptions={{ headerShown: false }}>
    <DiscoverStack.Screen name="DiscoverRoot">
      {({ navigation }) => (
        <DiscoverScreen
          onOpenProfile={(userId) => navigation.navigate('PublicProfile', { userId })}
          onOpenJob={(jobId) => navigation.navigate('JobDetails', { jobId })}
          onOpenJobsHub={() => navigation.navigate('JobsHub')}
          onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
          onOpenOpportunities={() => tabNav.navigate('Opportunities')}
          onOpenCampaign={(campaignId) => navigation.navigate('CampaignDetails', { campaignId })}
          onOpenSponsorships={() => navigation.navigate('CampaignMarketplace')}
          onOpenFeedPosts={() => navigation.navigate('FeedPosts')}
        />
      )}
    </DiscoverStack.Screen>
    {renderSharedDetailScreens(DiscoverStack)}
  </DiscoverStack.Navigator>
);

const CreateTabStackScreen: React.FC<{
  navigation: { navigate: (tab: MainTabName) => void };
}> = ({ navigation: tabNav }) => (
  <CreateStack.Navigator screenOptions={{ headerShown: false }}>
    <CreateStack.Screen name="CreateRoot">
      {({ navigation }) => (
        <UploadVideoScreen
          onOpenTranslationManager={(videoId) =>
            navigation.navigate('VideoTranslationManager', { videoId })
          }
          onUploadSuccess={() => tabNav.navigate('Home')}
        />
      )}
    </CreateStack.Screen>
    {renderSharedDetailScreens(CreateStack)}
  </CreateStack.Navigator>
);

const OpportunitiesTabStackScreen: React.FC = () => (
  <OpportunitiesStack.Navigator screenOptions={{ headerShown: false }}>
    <OpportunitiesStack.Screen name="OpportunitiesRoot">
      {({ navigation }) => (
        <OpportunitiesScreen
          onOpenProject={(projectId) => navigation.navigate('ProjectDetails', { projectId })}
          onCreateProject={() => navigation.navigate('CreateProject')}
          onOpenWorkspace={(projectId) => navigation.navigate('ProjectWorkspace', { projectId })}
          onOpenSponsorships={() => navigation.navigate('CampaignMarketplace')}
          onOpenCreatorHub={() => navigation.navigate('CreatorDashboard')}
          onOpenBrandCampaigns={() => navigation.navigate('MyCampaigns')}
          onOpenJobsHub={() => navigation.navigate('JobsHub')}
        />
      )}
    </OpportunitiesStack.Screen>
    {renderSharedDetailScreens(OpportunitiesStack)}
  </OpportunitiesStack.Navigator>
);

const ProfileTabStackScreen: React.FC = () => (
  <ProfileStack.Navigator screenOptions={{ headerShown: false }}>
    <ProfileStack.Screen name="ProfileRoot">
      {({ navigation }) => (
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
          onOpenAnalytics={() => navigation.navigate('UserAnalytics')}
          onOpenUploadStory={() => navigation.navigate('UploadStory')}
          onOpenNetworkHub={(initialTab) => navigation.navigate('NetworkHub', { initialTab })}
          onOpenProfileViews={() => navigation.navigate('ProfileViews')}
        />
      )}
    </ProfileStack.Screen>
    {renderSharedDetailScreens(ProfileStack)}
  </ProfileStack.Navigator>
);

const MainTabs: React.FC = () => {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Platform.OS === 'web' ? 0 : Math.max(insets.bottom, 0);

  return (
    <Tab.Navigator
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: Platform.OS !== 'web',
        tabBarActiveTintColor: theme.secondary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarAllowFontScaling: true,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
        },
        tabBarStyle: {
          height: 64 + bottomInset,
          paddingBottom: 8 + bottomInset,
          paddingTop: 6,
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeTabStackScreen}
        options={{
          tabBarAccessibilityLabel: 'Home',
          tabBarButtonTestID: 'tab-home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} />,
        }}
      />

      <Tab.Screen
        name="Discover"
        component={DiscoverTabStackScreen}
        options={{
          tabBarAccessibilityLabel: 'Discover',
          tabBarButtonTestID: 'tab-discover',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass-outline" color={color} size={size} />
          ),
        }}
      />

      <Tab.Screen
        name="Create"
        component={CreateTabStackScreen}
        options={{
          tabBarLabel: '',
          tabBarAccessibilityLabel: 'Create',
          tabBarButtonTestID: 'tab-create',
          tabBarIcon: () => (
            <View style={[styles.createBtn, { backgroundColor: theme.secondary }]}>
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </View>
          ),
        }}
      />

      <Tab.Screen
        name="Opportunities"
        component={OpportunitiesTabStackScreen}
        options={{
          tabBarAccessibilityLabel: 'Opportunities',
          tabBarButtonTestID: 'tab-opportunities',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="briefcase-outline" color={color} size={size} />
          ),
        }}
      />

      <Tab.Screen
        name="Profile"
        component={ProfileTabStackScreen}
        options={{
          tabBarAccessibilityLabel: 'Profile',
          tabBarButtonTestID: 'tab-profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" color={color} size={size} />
          ),
        }}
      />
    </Tab.Navigator>
  );
};

const RootNavigator: React.FC = () => {
  const { isInitializing, isAuthenticated, user } = useAuth();
  const { isDark } = useTheme();
  const [skippedOnboarding, setSkippedOnboarding] = useState(false);
  const [navReady, setNavReady] = useState(false);
  const pendingVerifyTokenRef = useRef<string | null>(null);
  const pendingResetTokenRef = useRef<string | null>(null);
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

    const resetToken = pendingResetTokenRef.current;
    if (resetToken && !isAuthenticated) {
      pendingResetTokenRef.current = null;
      (rootNavRef.navigate as (screen: string, params?: Record<string, unknown>) => void)(
        'ForgotPassword',
        { initialResetToken: resetToken },
      );
      return;
    }

    const notifTarget = pendingNotificationRef.current;
    if (notifTarget && canAccessMainStack) {
      pendingNotificationRef.current = null;
      const activeTab = extractActiveMainTab(rootNavRef.getRootState());
      const action = buildNotificationNavigationAction(notifTarget, activeTab);
      const nav = rootNavRef.navigate as (screen: string, params?: Record<string, unknown>) => void;
      if (action.type === 'ROOT') {
        nav(action.screen, action.params);
      } else if (action.type === 'TAB') {
        nav('MainTabs', { screen: action.tab });
      } else {
        nav(action.rootScreen, {
          screen: action.tab,
          params: {
            screen: action.screen,
            params: action.params,
            initial: action.initial,
          },
        });
      }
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
    void ensureUserNotificationChannel();

    const handleIncomingUrl = (url: string | null | undefined) => {
      const verifyToken = parseVerificationDeepLink(url);
      if (verifyToken) {
        pendingVerifyTokenRef.current = verifyToken;
        flushPendingNavigation();
        return;
      }
      const resetToken = parseResetPasswordDeepLink(url);
      if (resetToken) {
        pendingResetTokenRef.current = resetToken;
        flushPendingNavigation();
      }
    };

    void Linking.getInitialURL()
      .then(handleIncomingUrl)
      .catch(() => {});

    const linkSub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    const foregroundPushCleanup = subscribeUserForegroundPushMessages();
    const pushSubCleanup = subscribeUserNotificationTaps((target) => {
      pendingNotificationRef.current = target;
      flushPendingNavigation();
    });

    return () => {
      linkSub.remove();
      foregroundPushCleanup();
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
            {({ navigation, route }) => (
              <ForgotPasswordScreen
                initialResetToken={route.params?.initialResetToken}
                onBack={() =>
                  navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Login')
                }
              />
            )}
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
        <RootStack.Navigator screenOptions={{ headerShown: false }}>
          <RootStack.Screen name="MainTabs" component={MainTabs} />
          <RootStack.Screen name="UploadStory">
            {({ navigation }) => (
              <UploadStoryScreen
                onBack={() => navigation.goBack()}
                onPublished={() => navigation.goBack()}
              />
            )}
          </RootStack.Screen>
          <RootStack.Screen name="VerifyEmail">
            {({ navigation, route }) => (
              <VerifyEmailScreen
                initialToken={route.params?.initialToken}
                onBack={() => navigation.goBack()}
              />
            )}
          </RootStack.Screen>
        </RootStack.Navigator>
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
