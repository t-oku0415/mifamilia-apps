// 新しいアプリの署名設定を、Expoのサーバーに非対話で登録する。
// 使い方: EAS_ROOT=<eas-cliのフォルダ> node setup-ios-creds.js <profile.mobileprovision>
// アプリのフォルダで実行する（app.json の projectId と bundleIdentifier を使う）。
const fs = require('fs');
const path = require('path');
const root = process.env.EAS_ROOT;
const { createGraphqlClient } = require(root + '/build/commandUtils/context/contextUtils/createGraphqlClient');
const { getOwnerAccountForProjectIdAsync } = require(root + '/build/project/projectUtils');
const ios = require(root + '/build/credentials/ios/api/GraphqlClient');

(async () => {
  const profilePath = process.argv[2];
  const exp = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'app.json'), 'utf8')).expo;
  const g = createGraphqlClient({ accessToken: process.env.EXPO_TOKEN, sessionSecret: null });
  const account = await getOwnerAccountForProjectIdAsync(g, exp.extra.eas.projectId);
  const app = { account, projectName: exp.slug, bundleIdentifier: exp.ios.bundleIdentifier };
  const existing = await ios.getIosAppCredentialsWithBuildCredentialsAsync(g, app, { iosDistributionType: 'APP_STORE' }).catch(() => null);
  const bc = existing && existing.iosAppBuildCredentialsList && existing.iosAppBuildCredentialsList[0];
  if (bc && bc.distributionCertificate && bc.provisioningProfile) {
    console.log('already configured, skip');
    return;
  }
  const team = await ios.createOrGetExistingAppleTeamAndUpdateNameIfChangedAsync(g, account.id, { appleTeamIdentifier: process.env.EXPO_APPLE_TEAM_ID });
  const aai = await ios.createOrGetExistingAppleAppIdentifierAsync(g, app, team);
  const certs = await ios.getDistributionCertificatesForAccountAsync(g, account);
  const cert = certs.filter((c) => !c.appleTeam || c.appleTeam.appleTeamIdentifier === process.env.EXPO_APPLE_TEAM_ID)
    .sort((a, b) => new Date(b.validityNotAfter) - new Date(a.validityNotAfter))[0];
  if (!cert) throw new Error('no distribution certificate on Expo');
  console.log('using cert serial', cert.serialNumber);
  const pp = await ios.createProvisioningProfileAsync(g, app, aai, { appleProvisioningProfile: fs.readFileSync(profilePath, 'base64') });
  await ios.createOrUpdateIosAppBuildCredentialsAsync(g, app, {
    appleTeam: team,
    appleAppIdentifierId: aai.id,
    iosDistributionType: 'APP_STORE',
    appleProvisioningProfileId: pp.id,
    appleDistributionCertificateId: cert.id,
  });
  console.log('configured', app.bundleIdentifier);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
