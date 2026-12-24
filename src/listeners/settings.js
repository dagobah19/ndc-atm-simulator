const dialog = nodeRequire('electron').remote.dialog;

$(function () {
  const form = $('#settings-form');
  const startButton = $('#settings-submit-button');
  const validationMessage = $('#settings-validation-message');

  const keyTypes = ['master', 'pin'];

  // Use our explicit validation rules.
  form.attr('novalidate', 'novalidate');

  // --------------------------------------------------
  // Restore saved settings
  // --------------------------------------------------

  const savedHost = settings.get('host') || {};

  $('#settings-atm-host').val(savedHost.ip || '');
  $('#settings-atm-port').val(savedHost.port || '');
  $('#settings-luno').val(savedHost.luno || '');
  $('#settings-header').val(savedHost.header || '');

  $('#profile-name').val(settings.get('profile') || '');

  const savedImagePath = settings.get('image_path');

  $('#images-path').val(
    Array.isArray(savedImagePath)
      ? savedImagePath[0] || ''
      : typeof savedImagePath === 'string'
        ? savedImagePath
        : ''
  );

  // --------------------------------------------------
  // Cryptographic keys
  // --------------------------------------------------

  function normalizeKey(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .toUpperCase();
  }

  function isValidKey(value) {
    return /^[0-9A-F]{32}$/.test(value);
  }

  function updateKey(type) {
    const input = $('#settings-' + type + '-key');
    const checkValue = $('#settings-' + type + '-key-cv');

    const key = normalizeKey(input.val());

    if (input.val() !== key) {
      input.val(key);
    }

    checkValue.val('');

    if (!isValidKey(key)) {
      return;
    }

    try {
      const kcv = atmCrypto.getKeyCheckValue(key);

      checkValue.val(kcv || '');
    } catch (error) {
      console.error('Unable to calculate key check value.');
    }
  }

  keyTypes.forEach(function (type) {
    const input = $('#settings-' + type + '-key');

    input.val(settings.get(type + '_key') || '');

    updateKey(type);

    input.on('input change', function () {
      updateKey(type);
      validateSettings();
    });
  });

  // --------------------------------------------------
  // Optional image directory
  // --------------------------------------------------

  $('#open-file-manager').on('click', async function (event) {
    event.preventDefault();

    try {
      const result = await dialog.showOpenDialog({
        title: 'Select ATM Screen Directory',
        properties: ['openDirectory']
      });

      if (!result.canceled && result.filePaths.length > 0) {
        $('#images-path').val(result.filePaths[0]);
      }
    } catch (error) {
      console.error('Unable to select image directory.', error);
    }
  });

  // --------------------------------------------------
  // Form validation
  // --------------------------------------------------

  function validateSettings() {
    const errors = [];

    const hostname = $('#settings-atm-host').val().trim();
    const port = $('#settings-atm-port').val().trim();
    const luno = $('#settings-luno').val().trim();

    if (!hostname || /\s/.test(hostname)) {
      errors.push('Enter a hostname or IP address.');
    }

    if (
      !/^\d{1,5}$/.test(port) ||
      Number(port) < 1 ||
      Number(port) > 65535
    ) {
      errors.push('Enter a valid TCP port (1-65535).');
    }

    if (!/^(?:\d{3}|\d{9})$/.test(luno)) {
      errors.push('LUNO must contain 3 or 9 digits.');
    }

    keyTypes.forEach(function (type) {
      const key = normalizeKey(
        $('#settings-' + type + '-key').val()
      );

      const label = type === 'master' ? 'Master' : 'PIN';

      if (!isValidKey(key)) {
        errors.push(
          label + ' key must contain 32 hexadecimal characters.'
        );
      } else if (!$('#settings-' + type + '-key-cv').val()) {
        errors.push(label + ' key check value unavailable.');
      }
    });

    const valid = errors.length === 0;

    startButton.prop('disabled', !valid);

    validationMessage
      .text(errors.join(' '))
      .toggleClass('text-danger', !valid);

    return valid;
  }

  $('#settings-atm-host, #settings-atm-port, #settings-luno')
    .on('input change', validateSettings);

  // Validate restored values immediately.
  validateSettings();

  // --------------------------------------------------
  // Start simulator
  // --------------------------------------------------

  form.on('submit', function (event) {
    event.preventDefault();

    if (!validateSettings()) {
      return;
    }

    const connection = {
      ip: $('#settings-atm-host').val().trim(),
      port: Number($('#settings-atm-port').val().trim()),
      luno: $('#settings-luno').val().trim(),
      header: $('#settings-header').val() || ''
    };

    const masterKey = normalizeKey(
      $('#settings-master-key').val()
    );

    const pinKey = normalizeKey(
      $('#settings-pin-key').val()
    );

    const imagePath = $('#images-path').val().trim();

    // Persist connection settings.
    settings.set('host', connection);
    settings.set('profile', $('#profile-name').val().trim());
    settings.set('image_path', imagePath);

    // Update the active ATM crypto service.
    // These setters also persist the keys.
    atm.crypto.setMasterKey(masterKey);
    atm.crypto.setTerminalKey(pinKey);

    // Reinitialize the active NDC message builder.
    builder = new Builder(
      connection.luno,
      connection.header
    );

    // Transition to the simulator.
    $('#settings-page').hide();
    $('#navbar').show();
    $('#atm-button-menu').click();

    // Establish the host connection.
    ipc.send(
      'settings-entered-network-connect',
      connection
    );
  });
});