const certificateService = require('../services/certificateService');
const asyncHandler = require('../utils/asyncHandler');

const listAdminCertificates = asyncHandler(async (_req, res) => {
  const { candidates, certificates } = await certificateService.listCertificateManagementData();

  res.render('admin/certificates/index', {
    title: 'Certificate Management',
    breadcrumbs: [
      { label: 'Administration', href: '/admin/dashboard' },
      { label: 'Certificates', href: null },
    ],
    candidates,
    certificates,
  });
});

const issueCertificate = asyncHandler(async (req, res) => {
  const reissue = req.body.reissue === 'true';
  try {
    const cert = await certificateService.issueCertificate(req.params.enrollmentId, req.user, {
      reissue,
    });
    req.flash('success', `Certificate ${cert.certificateId} issued successfully.`);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect('/admin/certificates');
});

const revokeCertificate = asyncHandler(async (req, res) => {
  try {
    const cert = await certificateService.revokeCertificate(
      req.params.id,
      req.body.reason,
      req.user
    );
    req.flash('success', `Certificate ${cert.certificateId} has been revoked.`);
  } catch (err) {
    req.flash('error', err.message);
  }
  return res.redirect('/admin/certificates');
});

const listInternCertificates = asyncHandler(async (req, res) => {
  const certificates = await certificateService.listInternCertificates(req.user._id);

  res.render('certificates/index', {
    title: 'My Certificates',
    breadcrumbs: [
      { label: 'Dashboard', href: '/intern/dashboard' },
      { label: 'My Certificates', href: null },
    ],
    certificates,
  });
});

const downloadCertificate = asyncHandler(async (req, res) => {
  const { filePath, downloadName } = await certificateService.getAuthorizedCertificatePdf(
    req.params.id,
    req.user
  );
  return res.download(filePath, downloadName);
});

const showPublicVerification = asyncHandler(async (req, res) => {
  const queryCode = req.params.certificateId || req.query.code || '';
  const result = queryCode ? await certificateService.verifyPublicCertificate(queryCode) : null;

  res.render('certificates/verify', {
    title: 'Verify Certificate',
    queryCode,
    result,
    searched: Boolean(queryCode),
  });
});

module.exports = {
  listAdminCertificates,
  issueCertificate,
  revokeCertificate,
  listInternCertificates,
  downloadCertificate,
  showPublicVerification,
};
