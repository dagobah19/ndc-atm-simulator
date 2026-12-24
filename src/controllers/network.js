const net = require('net');
const Trace = require('atm-trace');

class Network {
  constructor(ipc, log) {
    this.ipc = ipc;
    this.log = log;

    this.trace = new Trace();
    this.isConnected = false;
  }

  /**
   * [getOutgoingMessageLength get the Message Header Length]
   * @param  {[type]} data [binary data]
   * @return {[type]}      [two-bytes length, e.g. '\x00\x0a' for 10-byte data]
   */
  getOutgoingMessageLength(data){
    return String.fromCharCode(data.length / 256) + String.fromCharCode(data.length % 256);
  }

  /**
   * [send description]
   * @param  {[type]} data [description]
   * @return {[type]}      [description]
   */
  send(data){
    let binary_data = Buffer(this.getOutgoingMessageLength(data) + data, 'binary');
    this.client.write(binary_data);
    this.trace.trace(binary_data, ' >> ' + binary_data.length + ' bytes sent:');
  }


  /**
   * [toggleConnect description]
   * @param  {[type]} host [description]
   * @param  {[type]} port [description]
   * @return {[type]}      [description]
   */
  toggleConnect(host, port){
    if(!this.isConnected){
      this.trace.trace('', ' >> Connecting to ' + host + ':' + port );

      this.client = net.createConnection({ host: host, port: port }, () => {
        this.isConnected = true;
        this.trace.trace('', ' >> Connected' );
        this.ipc.send('network-connection-status-change', this.isConnected);
      });

      this.client.on('error', (e) => {
        this.log.error(e);
      });

      this.client.on('end', _ => {
        this.isConnected = false;
        this.ipc.send('network-connection-status-change', this.isConnected);
        this.log.warn('Connection closed');
      });

      const client = this.client;

      let pending = Buffer.alloc(0);

      client.on('data', chunk => {
        pending = Buffer.concat([pending, chunk]);

        while (pending.length >= 2) {
          const length = pending.readUInt16BE(0);

          if (length === 0) {
            this.log.warn('Zero-length NDC message');

            client.destroy();

            this.isConnected = false;

            this.ipc.send(
              'network-connection-status-change',
              false
            );

            return;
          }

          if (pending.length < length + 2) {
            return;
          }

          const packet = Buffer.from(
            pending.subarray(0, length + 2)
          );

          pending = pending.subarray(length + 2);

          this.ipc.send('network-data-received', packet);
        }
      });
    }else{
      this.client.end();
    }
  }
}

module.exports = Network;

