function mc = read_measinfo_spreadsheet(file)
  setenv('CTAPI_METADATA_FILE',file);
  [status,json] = system(getenv('CTAPI_METADATA_COMMAND'));
  if status, error('Cannot read measurement metadata %s',file); endif
  mc = jsondecode(json);
endfunction
