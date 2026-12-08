function data = ctapi_invoke(entry,args,mode)
  global ctapi_runs ctapi_raw ctapi_recipe ctapi_missing_metadata;
  ctapi_missing_metadata = '';
  ctapi_runs = {}; ctapi_raw = struct(); ctapi_recipe = struct();
  [folder,name] = fileparts(entry);
  addpath(folder,'-end');
  if !strcmp(which(name),entry), error('Unexpected entry point resolution'); endif
  if strcmp(mode,'script')
    run(entry);
  else
    req = jsondecode(args);
    kv = {};
    for key = fieldnames(req)'
      kv(end+1:end+2) = {key{1}, ctapi_arg(req.(key{1}))};
    endfor
    feval(name,kv{:});
  endif
  if !isempty(ctapi_missing_metadata), error('%s',ctapi_missing_metadata); endif
  if isempty(ctapi_runs), error('No CTAP execution calls were captured'); endif
  data = jsonencode(ctapi_runs);
endfunction
