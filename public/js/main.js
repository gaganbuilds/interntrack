document.addEventListener('DOMContentLoaded', () => {
  // Password visibility toggle
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;

      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.textContent = isPassword ? 'Hide' : 'Show';
      btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  });

  // Reusable confirmation modal for sensitive actions
  const confirmModalEl = document.getElementById('confirmActionModal');
  if (confirmModalEl && typeof bootstrap !== 'undefined') {
    const confirmModal = new bootstrap.Modal(confirmModalEl);
    const titleEl = document.getElementById('confirmModalTitle');
    const bodyEl = document.getElementById('confirmModalBody');
    const submitBtnEl = document.getElementById('confirmModalSubmit');
    let pendingForm = null;

    document.querySelectorAll('[data-confirm-form]').forEach((trigger) => {
      trigger.addEventListener('click', (event) => {
        event.preventDefault();
        const form = trigger.closest('form');
        if (!form) return;

        pendingForm = form;
        titleEl.textContent = trigger.getAttribute('data-confirm-title') || 'Confirm Action';
        bodyEl.textContent =
          trigger.getAttribute('data-confirm-message') || 'Are you sure you want to proceed?';
        const btnClass = trigger.getAttribute('data-confirm-btn-class') || 'btn-emerald';
        submitBtnEl.className = `btn ${btnClass}`;
        submitBtnEl.textContent = trigger.getAttribute('data-confirm-btn-text') || 'Confirm';
        confirmModal.show();
      });
    });

    if (submitBtnEl) {
      submitBtnEl.addEventListener('click', () => {
        if (pendingForm) {
          const formToSubmit = pendingForm;
          pendingForm = null;
          confirmModal.hide();
          formToSubmit.submit();
        }
      });
    }
  }

  // Admin user distribution chart (Chart.js)
  const chartCanvas = document.getElementById('userDistributionChart');
  if (chartCanvas && typeof Chart !== 'undefined') {
    const interns = Number(chartCanvas.getAttribute('data-interns') || 0);
    const mentors = Number(chartCanvas.getAttribute('data-mentors') || 0);
    const admins = Number(chartCanvas.getAttribute('data-admins') || 0);

    new Chart(chartCanvas, {
      type: 'doughnut',
      data: {
        labels: ['Interns', 'Mentors', 'Administrators'],
        datasets: [
          {
            data: [interns, mentors, admins],
            backgroundColor: ['#059669', '#0ea5e9', '#334155'],
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              usePointStyle: true,
              padding: 16,
            },
          },
        },
        cutout: '65%',
      },
    });
  }
});
