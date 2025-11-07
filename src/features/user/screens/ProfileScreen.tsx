import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaView, ScrollView, View, Image, Linking, Alert } from 'react-native';
import {
  faAngleDown,
  faSignOut,
  faUser,
  faShieldAlt,
  faEnvelope,
  faPhone,
  faIdBadge,
} from '@fortawesome/free-solid-svg-icons';

import { CtaButton } from '@lib/ui/components/CtaButton';
import { Icon } from '@lib/ui/components/Icon';
import { ListItem } from '@lib/ui/components/ListItem';
import { OverviewList } from '@lib/ui/components/OverviewList';
import { RefreshControl } from '@lib/ui/components/RefreshControl';
import { Row } from '@lib/ui/components/Row';
import { Section } from '@lib/ui/components/Section';
import { SectionHeader } from '@lib/ui/components/SectionHeader';
import { StatefulMenuView } from '@lib/ui/components/StatefulMenuView';
import { Text } from '@lib/ui/components/Text';
import { useTheme } from '@lib/ui/hooks/useTheme';

import { MenuAction, NativeActionEvent } from '@react-native-menu/menu';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import { filterUnread, hasUnreadMessages } from '../../../../src/utils/messages';
import { BottomBarSpacer } from '../../../core/components/BottomBarSpacer';
import { CardSwiper } from '../../../core/components/CardSwiper';
import { useOfflineDisabled } from '../../../core/hooks/useOfflineDisabled';
import { useLogout } from '../../../core/queries/authHooks';
import {
  MESSAGES_QUERY_KEY,
  useGetMessages,
  useGetStudent,
} from '../../../core/queries/studentHooks';
import { CareerStatus } from '../components/CareerStatus';
import { UserStackParamList } from '../components/UserNavigator';
import { Student } from '../../../lib/api-client';

type Props = NativeStackScreenProps<UserStackParamList, 'Profile'>;

type UserDetailsProps = { student?: Student };

const UserDetails = ({ student }: UserDetailsProps) => {
  const { t } = useTranslation();
  const { spacing, fontSizes, palettes } = useTheme();

  const profileImage = student?.profilePicture || student?.smartCardPicture;
  const displayName = [student?.name, student?.surname].filter(Boolean).join(' ').trim();
  const studyPrograms = (student as any)?.study_programs_as_student as
    | { id: string; title: string; program_type?: string | null }[]
    | undefined;
  const primaryProgram = studyPrograms?.[0];
  const username = student?.login;

  return (
    <Section accessible={false} style={{ marginTop: spacing[3], paddingHorizontal: spacing[3] }}>
      <View
        style={{
          backgroundColor: palettes.primary[50],
          borderRadius: 20,
          paddingHorizontal: spacing[4],
          paddingVertical: spacing[4],
          alignItems: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 3,
        }}
      >
        <View style={{ alignItems: 'center', marginBottom: spacing[3] }}>
          {profileImage ? (
            <Image
              source={{ uri: profileImage }}
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                backgroundColor: palettes.gray[200],
              }}
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('profileScreen.profilePicture')}
            />
          ) : (
            <View
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                backgroundColor: palettes.gray[200],
                justifyContent: 'center',
                alignItems: 'center',
              }}
              accessible
              accessibilityRole="image"
              accessibilityLabel={t('profileScreen.defaultProfilePicture')}
            >
              <Icon
                icon={faUser}
                size={fontSizes['2xl']}
                color={palettes.gray[500]}
              />
            </View>
          )}
        </View>

        <Text
          variant="heading"
          style={{
            fontSize: fontSizes['xl'],
            fontWeight: '700',
            color: palettes.primary[700],
            textAlign: 'center',
          }}
        >
          {displayName || username || t('profileScreen.profileTitle')}
        </Text>

        {username ? (
          <Text style={{ marginTop: spacing[1], color: palettes.gray[600] }}>@{username}</Text>
        ) : null}

        {primaryProgram?.title ? (
          <Text
            style={{
              marginTop: spacing[2],
              color: palettes.primary[600],
              textAlign: 'center',
            }}
          >
            {primaryProgram.program_type
              ? `${primaryProgram.title} • ${primaryProgram.program_type}`
              : primaryProgram.title}
          </Text>
        ) : null}

        {student?.status ? (
          <View
            style={{
              marginTop: spacing[3],
              paddingHorizontal: spacing[3],
              paddingVertical: spacing[1],
              borderRadius: 999,
              backgroundColor: palettes.primary[100],
            }}
          >
            <Text style={{ color: palettes.primary[700], fontWeight: '600' }}>
              {student.status}
            </Text>
          </View>
        ) : null}
      </View>
    </Section>
  );
};

const HeaderRightDropdown = ({
  student,
  isOffline,
}: {
  student?: Student;
  isOffline: boolean;
}) => {
  const { t } = useTranslation();
  const { palettes, spacing } = useTheme();

  const username = student?.login || '';
  const studyPrograms = (student as any)?.study_programs_as_student as
    | { id: string; title: string }[]
    | undefined;
  const canSwitchCareer = ((studyPrograms?.length || 0) > 1) && !isOffline;

  const actions = useMemo<MenuAction[]>(() => {
    if (!canSwitchCareer) return [];
    return studyPrograms?.map((program) => ({
      id: program.id,
      title: program.title,
      state: undefined,
    })) || [];
  }, [canSwitchCareer, student]);

  const onPressAction = useCallback(
    ({ nativeEvent: { event } }: NativeActionEvent) => {
      // Future: trigger program switch mutation
    },
    []
  );

  return (
    <View
      style={{ padding: spacing[2] }}
      accessible
      accessibilityRole={canSwitchCareer ? 'button' : 'text'}
      accessibilityLabel={`${t('common.username')} ${username} ${
        canSwitchCareer ? t('common.switchCareerLabel') : ''
      }`}
    >
      <StatefulMenuView actions={actions} onPressAction={onPressAction}>
        <Row>
          <Text variant="link" style={{ marginRight: 5 }}>
            {username}
          </Text>
          {canSwitchCareer && (
            <Icon icon={faAngleDown} color={palettes.primary[500]} />
          )}
        </Row>
      </StatefulMenuView>
    </View>
  );
};

export const ProfileScreen = ({ navigation, route }: Props) => {
  const { t } = useTranslation();
  const { firstRequest } = route.params;
  const { fontSizes, spacing, palettes } = useTheme();
  const { mutate: handleLogout } = useLogout();

  const studentQuery = useGetStudent();
  const student = studentQuery.data;

  const queryClient = useQueryClient();
  const messages = useGetMessages();

  const primaryProgram = useMemo(() => {
    const programs = (student as any)?.study_programs_as_student as
      | { id: string; title: string; program_type?: string | null }[]
      | undefined;
    return programs?.[0] || null;
  }, [student]);

  const areMessagesMissing = useCallback(
    () => queryClient.getQueryData(MESSAGES_QUERY_KEY) === undefined,
    [queryClient]
  );

  const areMessagesDisabled = useOfflineDisabled(areMessagesMissing);
  const isOffline = useOfflineDisabled();

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderRightDropdown student={student} isOffline={isOffline} />
      ),
    });
  }, [isOffline, navigation, student]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl manual queries={[studentQuery]} />}
    >
      <SafeAreaView>
        {/* Smart Card / User Details */}
        <View
          accessible
          accessibilityLabel={`${t('profileScreen.smartCard')}. ${t(
            'common.username'
          )} ${student?.login || ''}, ${student?.name || ''} ${student?.surname || ''}`}
        >
          {student &&
          (student.smartCardPicture ||
            student.europeanStudentCard?.canBeRequested) ? (
            <CardSwiper student={student} firstRequest={firstRequest} />
          ) : (
            <UserDetails student={student} />
          )}
        </View>

        {/* <Section accessible={false} style={{ paddingHorizontal: spacing[0] }}>
          <SectionHeader
            title={t('profileScreen.contactDetails', { defaultValue: 'Contact details' })}
          />
          <OverviewList>
            {student?.email ? (
              <ListItem
                leadingItem={<Icon icon={faEnvelope} size={fontSizes.lg} color={palettes.primary[600]} />}
                title={student.email}
                subtitle={t('profileScreen.emailLabel', { defaultValue: 'Email' })}
                accessibilityLabel={student.email}
              />
            ) : null}
            {student?.phone_number ? (
              <ListItem
                leadingItem={<Icon icon={faPhone} size={fontSizes.lg} color={palettes.primary[600]} />}
                title={student.phone_number}
                subtitle={t('profileScreen.phoneLabel', { defaultValue: 'Phone' })}
                accessibilityLabel={student.phone_number}
              />
            ) : null}
            {student?.login ? (
              <ListItem
                leadingItem={<Icon icon={faIdBadge} size={fontSizes.lg} color={palettes.primary[600]} />}
                title={student.login}
                subtitle={t('profileScreen.usernameLabel', { defaultValue: 'Username' })}
                accessibilityLabel={student.login}
              />
            ) : null}
          </OverviewList>
        </Section> */}

        {/* Career Section */}
        <Section accessible={false}>
          <SectionHeader
            title={t('common.career')}
            trailingItem={
              student?.status ? <CareerStatus status={student.status} /> : null
            }
          />
          <OverviewList>
            <ListItem
                title={`${student?.surname ?? ''} ${student?.name ?? ''}`}
                subtitle={primaryProgram ? `${primaryProgram.title} (${primaryProgram.program_type})` : ''}
                leadingItem={<Icon icon={faUser} size={fontSizes.xl} />}
                linkTo={{
                  screen: 'Degree',
                  params: {
                    id: primaryProgram?.id,
                    title: primaryProgram?.title,
                    type: primaryProgram?.program_type,
                    description: (primaryProgram as any)?.description,
                  },
                }}
                accessible
                accessibilityLabel={primaryProgram?.title || ''}
              />

          </OverviewList>

          {/* Logout Button */}
          <CtaButton
            absolute={false}
            disabled={isOffline}
            title={t('common.logout')}
            action={handleLogout}
            icon={faSignOut}
          />

          {/* Privacy Policy Button */}
          <CtaButton
            absolute={false}
            disabled={false}
            variant="outlined"
            title="Privacy Policy"
            action={() => {
              const url = 'https://edu.qalb.uz/privacy-policy';
              Linking.canOpenURL(url)
                .then((supported) => {
                  if (supported) {
                    Linking.openURL(url);
                  } else {
                    Alert.alert('Error', 'Cannot open URL: ' + url);
                  }
                })
                .catch((err) => {
                  console.error('Error opening URL:', err);
                  Alert.alert('Error', 'Failed to open Privacy Policy');
                });
            }}
            icon={faShieldAlt}
          />
        </Section>

        <BottomBarSpacer />
      </SafeAreaView>
    </ScrollView>
  );
};
