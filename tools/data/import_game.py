"""Import one complete game dataset through its native extraction adapter."""
import argparse
from tools.paths import ROOT
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__, add_help=False)
parser.add_argument('game', choices=['5', '6', '7'])
if len(sys.argv) == 1 or sys.argv[1] in ['-h', '--help']:
    parser.print_help()
    sys.exit(0)
args, options = parser.parse_known_args()
sys.exit(subprocess.call([sys.executable, '-m', 'tools.data.civ' + args.game + '.import_data', *options], cwd=ROOT))
