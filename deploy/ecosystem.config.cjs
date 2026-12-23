module.exports = {
  apps: [
    {
      name: 'vyonex-api',
      cwd: '/var/www/vyonex/current/apps/backend',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '900M',
      kill_timeout: 12000,
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      env_production: {
        NODE_ENV: 'production',
        ENABLE_IN_PROCESS_WORKERS: 'false',
      },
      env_staging: {
        NODE_ENV: 'staging',
        ENABLE_IN_PROCESS_WORKERS: 'false',
      },
    },
    {
      name: 'vyonex-worker',
      cwd: '/var/www/vyonex/current/apps/backend',
      script: 'dist/worker.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '750M',
      kill_timeout: 15000,
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      env_production: {
        NODE_ENV: 'production',
        ENABLE_IN_PROCESS_WORKERS: 'true',
      },
      env_staging: {
        NODE_ENV: 'staging',
        ENABLE_IN_PROCESS_WORKERS: 'true',
      },
    },
  ],
};
