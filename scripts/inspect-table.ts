import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  type ScanCommandInput,
} from '@aws-sdk/lib-dynamodb';

function readArgs(argv: string[]): { tableName: string; region: string } {
  let tableName = process.env.TABLE_NAME ?? '';
  let region = process.env.AWS_REGION ?? 'ap-south-1';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--region') {
      const value = argv[i + 1];
      if (!value) {
        throw new Error('--region needs a value');
      }
      region = value;
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      tableName = arg;
    }
  }
  if (!tableName) {
    throw new Error('Usage: npx tsx scripts/inspect-table.ts <TableName> [--region ap-south-1]');
  }
  return { tableName, region };
}

async function main(): Promise<void> {
  let options: { tableName: string; region: string };
  try {
    options = readArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid arguments');
    process.exitCode = 1;
    return;
  }

  const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({ region: options.region }));
  let exclusiveStartKey: ScanCommandInput['ExclusiveStartKey'];
  let count = 0;

  do {
    const page = await documentClient.send(
      new ScanCommand({
        TableName: options.tableName,
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );
    for (const item of page.Items ?? []) {
      count += 1;
      console.log(JSON.stringify(item, null, 2));
    }
    exclusiveStartKey = page.LastEvaluatedKey;
  } while (exclusiveStartKey);

  console.error(`Scanned ${count} items from ${options.tableName}`);
}

await main();
